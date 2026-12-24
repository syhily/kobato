import type { StoredUploadRecord } from '@kobato/sdk/browser/resumable-upload-model'

import { createResumableUpload, type ResumableUpload, type UploadTicket } from '@kobato/sdk/browser/resumable-upload'
import { createBrowserUploadStore } from '@kobato/sdk/browser/resumable-upload-store'
import {
  canonicalize,
  flush,
  HOUR_MS,
  makeFile,
  setupResumableUploadTest,
} from '@kobato/sdk/tests/utils/resumable-upload-harness'
import { FakeHttpStack, installTusFakes } from '@kobato/sdk/tests/utils/tus-fakes'
import { describe, expect, it, vi } from 'vitest'

const BASE = '/rpc/tus/admin'

function makeTicket(id: string, overrides: Partial<UploadTicket> = {}): UploadTicket {
  return {
    id,
    uploadUrl: overrides.uploadUrl ?? `${location.origin}${BASE}/${id}`,
    chunkSize: overrides.chunkSize ?? 64,
    expiresAt: overrides.expiresAt ?? new Date(Date.now() + HOUR_MS).toISOString(),
  }
}

function makeRecord(overrides: Partial<StoredUploadRecord> = {}): StoredUploadRecord {
  const ticket = overrides.ticket ?? makeTicket('00000000-0000-4000-8000-000000000001')
  return {
    v: 1,
    scope: 'admin',
    key: 'surface-key',
    ticket,
    fileFacts: { name: 'photo.jpg', type: 'image/jpeg', size: 10, lastModified: 1 },
    intent: { target: 'og' },
    sentBytes: 0,
    createdAt: new Date().toISOString(),
    ...overrides,
  }
}

function fingerprintFor(file: File, intent: unknown = { target: 'og' }, key = 'surface-key'): string {
  return JSON.stringify([
    'kobato-upload-v1',
    location.origin,
    null,
    'admin',
    'image',
    key,
    canonicalize(intent),
    file.name,
    file.type,
    file.size,
    file.lastModified,
  ])
}

setupResumableUploadTest({ clearLocalStorage: true, restoreMocks: true })

describe('the localStorage resume record adapter', () => {
  it('persists records and lists them by surface key across adapter instances', () => {
    const store = createBrowserUploadStore()
    expect(store.durable).toBe(true)
    const record = makeRecord()
    store.write(fingerprintFor(makeFile()), record)

    expect(store.read(fingerprintFor(makeFile()))).toMatchObject({ ticket: { id: record.ticket.id } })

    const second = createBrowserUploadStore()
    expect(second.read(fingerprintFor(makeFile()))).not.toBeNull()
    expect(second.listByKey('admin', 'surface-key')).toHaveLength(1)
    expect(second.listByKey('admin', 'other-key')).toHaveLength(0)
    expect(second.listByKey('account-setup', 'surface-key')).toHaveLength(0)

    second.remove(fingerprintFor(makeFile()))
    expect(second.read(fingerprintFor(makeFile()))).toBeNull()
    expect(second.listByKey('admin', 'surface-key')).toHaveLength(0)
  })

  it('rejects corrupt, expired, wrong-version, wrong-origin, wrong-scope and mismatched-id records on read', () => {
    const store = createBrowserUploadStore()
    const file = makeFile()
    const fingerprint = fingerprintFor(file)

    localStorage.setItem('kobato-upload:v1:record:' + encodeURIComponent(fingerprint), 'not-json')
    expect(store.read(fingerprint)).toBeNull()

    localStorage.setItem(
      'kobato-upload:v1:record:' + encodeURIComponent(fingerprint),
      JSON.stringify({ ...makeRecord(), v: 2 }),
    )
    expect(store.read(fingerprint)).toBeNull()

    store.write(
      fingerprint,
      makeRecord({
        ticket: makeTicket('00000000-0000-4000-8000-000000000002', {
          expiresAt: new Date(Date.now() - 1).toISOString(),
        }),
      }),
    )
    expect(store.read(fingerprint)).toBeNull()

    store.write(
      fingerprint,
      makeRecord({
        ticket: makeTicket('00000000-0000-4000-8000-000000000002', {
          uploadUrl: 'https://elsewhere.example/rpc/tus/admin/00000000-0000-4000-8000-000000000002',
        }),
      }),
    )
    expect(store.read(fingerprint)).toBeNull()

    store.write(
      fingerprint,
      makeRecord({
        ticket: makeTicket('00000000-0000-4000-8000-000000000002', {
          uploadUrl: `${location.origin}/rpc/tus/account/setup/00000000-0000-4000-8000-000000000002`,
        }),
      }),
    )
    expect(store.read(fingerprint)).toBeNull()

    store.write(
      fingerprint,
      makeRecord({
        ticket: makeTicket('00000000-0000-4000-8000-000000000002', {
          uploadUrl: `${location.origin}${BASE}/00000000-0000-4000-8000-000000000003`,
        }),
      }),
    )
    expect(store.read(fingerprint)).toBeNull()

    store.write(fingerprint, makeRecord({ sentBytes: -1 }))
    expect(store.read(fingerprint)).toBeNull()

    store.write(
      fingerprint,
      makeRecord({ ticket: makeTicket('00000000-0000-4000-8000-000000000002', { chunkSize: 0 }) }),
    )
    expect(store.read(fingerprint)).toBeNull()
  })

  it('discards corrupt and expired records from storage on read and prunes their index entries', () => {
    const store = createBrowserUploadStore()
    const file = makeFile()
    const fingerprint = fingerprintFor(file)
    const recordKey = 'kobato-upload:v1:record:' + encodeURIComponent(fingerprint)
    const indexKey = 'kobato-upload:v1:index:admin:surface-key'

    localStorage.setItem(recordKey, 'not-json')
    localStorage.setItem(indexKey, JSON.stringify([recordKey]))
    expect(store.read(fingerprint)).toBeNull()
    expect(localStorage.getItem(recordKey)).toBeNull()
    expect(store.listByKey('admin', 'surface-key')).toHaveLength(0)
    expect(localStorage.getItem(indexKey)).toBe('[]')

    store.write(
      fingerprint,
      makeRecord({
        ticket: makeTicket('00000000-0000-4000-8000-000000000002', {
          expiresAt: new Date(Date.now() - 1).toISOString(),
        }),
      }),
    )
    expect(localStorage.getItem(recordKey)).not.toBeNull()
    expect(store.read(fingerprint)).toBeNull()
    expect(localStorage.getItem(recordKey)).toBeNull()

    expect(store.listByKey('admin', 'surface-key')).toHaveLength(0)
    expect(localStorage.getItem(indexKey)).toBe('[]')
  })

  it('falls back to the in-memory adapter when localStorage refuses access', () => {
    const failing = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    const store = createBrowserUploadStore()
    expect(store.durable).toBe(false)
    const record = makeRecord()
    store.write(fingerprintFor(makeFile()), record)
    expect(store.read(fingerprintFor(makeFile()))).not.toBeNull()
    expect(store.listByKey('admin', 'surface-key')).toHaveLength(1)
    failing.mockRestore()
  })

  it('falls back to the in-memory adapter when a write exceeds the quota', () => {
    const realSetItem = Storage.prototype.setItem.bind(localStorage)
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key.startsWith('kobato-upload:v1:record:')) {
        throw new DOMException('quota', 'QuotaExceededError')
      }
      realSetItem(key, value)
    })
    const store = createBrowserUploadStore()
    expect(store.durable).toBe(true)
    const record = makeRecord()
    store.write(fingerprintFor(makeFile()), record)
    expect(store.durable).toBe(false)
    expect(store.read(fingerprintFor(makeFile()))).not.toBeNull()
    expect(store.listByKey('admin', 'surface-key')).toHaveLength(1)
    spy.mockRestore()
  })
})

describe('the controller without durable storage', () => {
  it('reports reloadResumable false and keeps the in-page pause/resume working', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const realSetItem = Storage.prototype.setItem.bind(localStorage)
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key.startsWith('kobato-upload:v1:record:')) {
        throw new DOMException('quota', 'QuotaExceededError')
      }
      realSetItem(key, value)
    })

    const states: { reloadResumable: boolean; phase: string }[] = []
    const file = makeFile('backup.zip', 100)
    const controller: ResumableUpload<unknown> = createResumableUpload({
      scope: 'admin',
      kind: 'backup',
      resume: { key: 'durable-key', intent: { target: 'restore' } },
      create: async () => makeTicket('00000000-0000-4000-8000-000000000010'),
      complete: async () => 'done',
      fallbackErrorMessage: 'Upload failed',
      onState: (state) => {
        states.push({ reloadResumable: state.reloadResumable, phase: state.phase })
      },
    })

    const promise = controller.start(file)
    promise.catch(() => undefined)
    await flush()
    stack.last?.respond({
      status: 200,
      headers: {
        'Upload-Offset': '0',
        'Upload-Length': '100',
        'Upload-Expires': new Date(Date.now() + HOUR_MS).toISOString(),
      },
    })
    await flush()
    stack.last?.respond({
      status: 204,
      headers: { 'Upload-Offset': '40', 'Upload-Expires': new Date(Date.now() + HOUR_MS).toISOString() },
    })
    await flush()

    expect(states.some((state) => state.reloadResumable)).toBe(false)

    await controller.pause()
    await controller.resume()
    await flush()
    const head = stack.last
    head?.respond({
      status: 200,
      headers: {
        'Upload-Offset': '40',
        'Upload-Length': '100',
        'Upload-Expires': new Date(Date.now() + HOUR_MS).toISOString(),
      },
    })
    await flush()
    expect(stack.last?.headers.get('Upload-Offset')).toBe('40')

    const cancelled = controller.cancel()
    await flush()
    stack.ofMethod('DELETE')[0]?.respond({ status: 204, headers: {} })
    await cancelled
    await flush()
    spy.mockRestore()
    void promise
  })
})
