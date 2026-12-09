import type { ResumableUpload, UploadState, UploadTicket } from '@kobato/sdk/browser/resumable-upload'
import type { StoredUploadRecord } from '@kobato/sdk/browser/resumable-upload-model'
import type { RecordRemovalUploadStore } from '@kobato/sdk/browser/resumable-upload-store'

import { setCsrfToken } from '@kobato/sdk/browser/client'
import {
  createResumableUpload,
  discardResumableUpload,
  listPendingResumableUploads,
} from '@kobato/sdk/browser/resumable-upload'
import { isUploadBusyPhase } from '@kobato/sdk/browser/resumable-upload-model'
import { createMemoryUploadStore } from '@kobato/sdk/browser/resumable-upload-store'
import {
  canonicalize,
  flush,
  headHeaders,
  HOUR_MS,
  makeFile,
  openPatch,
  setupResumableUploadTest,
} from '@kobato/sdk/tests/utils/resumable-upload-harness'
import { FakeHttpStack, installTusFakes, lastOpenedFile } from '@kobato/sdk/tests/utils/tus-fakes'
import { describe, expect, it, vi } from 'vitest'

const ORIGIN = 'http://kobato.test'
const ADMIN_BASE = '/rpc/tus/admin'
const FALLBACK = 'Upload failed'

function uuidFor(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`
}

function ticketFor(index: number, overrides: Partial<UploadTicket> = {}): UploadTicket {
  const id = overrides.id ?? uuidFor(index)
  return {
    id,
    uploadUrl: overrides.uploadUrl ?? `${ORIGIN}${ADMIN_BASE}/${id}`,
    chunkSize: overrides.chunkSize ?? 64,
    expiresAt: overrides.expiresAt ?? new Date(Date.now() + HOUR_MS).toISOString(),
  }
}

interface FingerprintInput {
  scope?: 'admin' | 'account-setup'
  kind?: string
  key?: string
  intent?: unknown
  file: File
}

function fingerprintFor(input: FingerprintInput): string {
  return JSON.stringify([
    'kobato-upload-v1',
    ORIGIN,
    null,
    input.scope ?? 'admin',
    input.kind ?? 'image',
    input.key ?? 'surface-key',
    canonicalize(input.intent ?? { target: 'og' }),
    input.file.name,
    input.file.type,
    input.file.size,
    input.file.lastModified,
  ])
}

interface SeedInput extends FingerprintInput {
  ticket?: UploadTicket
  sentBytes?: number
  expiresAt?: string
  version?: number
}

function seedRecord(store: RecordRemovalUploadStore, input: SeedInput): StoredUploadRecord {
  const file = input.file
  const record: StoredUploadRecord = {
    v: 1,
    scope: input.scope ?? 'admin',
    key: input.key ?? 'surface-key',
    ticket: input.ticket ?? ticketFor(1, { expiresAt: input.expiresAt }),
    fileFacts: { name: file.name, type: file.type, size: file.size, lastModified: file.lastModified },
    intent: input.intent ?? { target: 'og' },
    sentBytes: input.sentBytes ?? 0,
    createdAt: new Date().toISOString(),
  }
  if (input.version !== undefined && input.version !== 1) {
    Object.assign(record, { v: input.version })
  }
  store.write(fingerprintFor(input), record)
  return record
}

function blobSizeOf(value: unknown): number {
  return value instanceof Blob ? value.size : 0
}

async function blobBytesOf(value: unknown): Promise<Uint8Array> {
  return value instanceof Blob ? new Uint8Array(await value.arrayBuffer()) : new Uint8Array(0)
}

interface Harness {
  stack: FakeHttpStack
  store: RecordRemovalUploadStore
  controller: ResumableUpload<unknown>
  states: UploadState[]
  createCalls: AbortSignal[]
  completeCalls: string[]
  ticketQueue: UploadTicket[]
  failCreateWith: (error: Error) => void
}

interface HarnessOptions {
  scope?: 'admin' | 'account-setup'
  kind?: string
  key?: string
  intent?: unknown
}

function makeHarness(options: HarnessOptions = {}): Harness {
  const stack = new FakeHttpStack()
  installTusFakes(stack)
  const store = createMemoryUploadStore()
  const states: UploadState[] = []
  const createCalls: AbortSignal[] = []
  const completeCalls: string[] = []
  const ticketQueue: UploadTicket[] = []
  let createError: Error | null = null
  let nextTicketIndex = 100
  const controller = createResumableUpload({
    scope: options.scope ?? 'admin',
    kind: options.kind ?? 'image',
    resume: { key: options.key ?? 'surface-key', intent: options.intent ?? { target: 'og' } },
    store,
    create: (signal) => {
      createCalls.push(signal)
      if (createError !== null) {
        return Promise.reject(createError)
      }
      const ticket = ticketQueue.shift()
      return Promise.resolve(ticket ?? ticketFor(nextTicketIndex++))
    },
    complete: async (id) => {
      completeCalls.push(id)
      return `completed:${id}`
    },
    fallbackErrorMessage: FALLBACK,
    onState: (state) => {
      states.push(state)
    },
  })
  return {
    stack,
    store,
    controller,
    states,
    createCalls,
    completeCalls,
    ticketQueue,
    failCreateWith: (error: Error) => {
      createError = error
    },
  }
}

interface WindowStub {
  listeners: Map<string, (() => void)[]>
  count(type: string): number
  dispatch(type: string): void
}

function stubWindow(): WindowStub {
  const listeners = new Map<string, (() => void)[]>()
  const bucket = (type: string): (() => void)[] => listeners.get(type) ?? []
  vi.stubGlobal('window', {
    addEventListener: (type: string, handler: () => void) => {
      listeners.set(type, [...bucket(type), handler])
    },
    removeEventListener: (type: string, handler: () => void) => {
      listeners.set(
        type,
        bucket(type).filter((registered) => registered !== handler),
      )
    },
  })
  return {
    listeners,
    count: (type: string) => bucket(type).length,
    dispatch: (type: string) => {
      for (const handler of bucket(type)) {
        handler()
      }
    },
  }
}

async function stubFetch(handler: (url: string, init: RequestInit) => Promise<Response>): Promise<void> {
  vi.stubGlobal('fetch', vi.fn(handler))
}

setupResumableUploadTest({ origin: ORIGIN })

describe('resumable upload controller transitions', () => {
  it('publishes preparing on start and uploading on the first patch progress', async () => {
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    const promise = harness.controller.start(file)
    await flush()

    expect(harness.states.at(-1)).toMatchObject({
      phase: 'preparing',
      fileName: 'a.jpg',
      totalBytes: 10,
      sentBytes: 0,
      percent: 0,
      attempt: 0,
      retryAt: null,
      error: null,
    })
    expect(harness.createCalls).toHaveLength(1)

    const head = harness.stack.last
    expect(head?.method).toBe('HEAD')
    head?.respond({ status: 200, headers: headHeaders(0, file.size) })
    await flush()

    const patch = harness.stack.last
    expect(patch?.method).toBe('PATCH')
    patch?.emitProgress(4)
    await vi.advanceTimersByTimeAsync(150)

    expect(harness.states.at(-1)).toMatchObject({ phase: 'uploading', sentBytes: 4 })

    patch?.respond({ status: 204, headers: headHeaders(10, 10) })
    await flush()

    expect(harness.states.at(-1)).toMatchObject({ phase: 'success', sentBytes: 10, percent: 100 })
    await expect(promise).resolves.toBe(`completed:${harness.completeCalls[0]}`)
    expect(harness.completeCalls).toHaveLength(1)
  })

  it('keeps percent capped at 99 until the last patch is acknowledged', async () => {
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    await openPatch(harness, file)

    const patch = harness.stack.last
    patch?.emitProgress(10)
    await vi.advanceTimersByTimeAsync(150)
    expect(harness.states.at(-1)?.percent).toBe(99)

    patch?.respond({ status: 204, headers: headHeaders(10, 10) })
    await flush()
    expect(harness.states.at(-1)?.percent).toBe(100)
  })

  it('estimates the speed over the last five seconds, evicts older samples and stays null before two samples', async () => {
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10_000)
    const { patch } = await openPatch(harness, file)

    patch?.emitProgress(0)
    await flush()
    expect(harness.states.at(-1)?.bytesPerSecond).toBeNull()

    await vi.advanceTimersByTimeAsync(1_000)
    patch?.emitProgress(1_000)
    await flush()
    expect(harness.states.at(-1)?.bytesPerSecond).toBeCloseTo(1_000, 0)

    await vi.advanceTimersByTimeAsync(4_500)
    patch?.emitProgress(1_100)
    await vi.advanceTimersByTimeAsync(1_000)
    patch?.emitProgress(1_200)
    await flush()
    expect(harness.states.at(-1)?.bytesPerSecond).toBeCloseTo(100, 0)
  })

  it('reports the retry delays 0/1000/3000/5000 in order with the zero-based attempt', async () => {
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    const { promise } = await openPatch(harness, file)
    const rejection = expect(promise).rejects.toThrow(FALLBACK)
    let patch = harness.stack.last

    const delays = [0, 1000, 3000, 5000]
    const observed: number[] = []
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      patch?.respond({ status: 500, headers: {} })
      await flush()
      const state = harness.states.at(-1)
      observed.push((state?.retryAt ?? 0) - Date.now())
      expect(state).toMatchObject({ phase: 'retrying', attempt })
      await vi.advanceTimersByTimeAsync(delays[attempt - 1] ?? 0)
      await flush()
      const head = harness.stack.last
      head?.respond({ status: 200, headers: headHeaders(0, file.size) })
      await flush()
      patch = harness.stack.last
    }

    expect(observed).toEqual(delays)

    patch?.respond({ status: 500, headers: {} })
    await flush()
    await rejection
    expect(harness.states.at(-1)).toMatchObject({
      phase: 'error',
      attempt: 4,
      retryAt: null,
      error: { status: 500, resumable: true, authRequired: false },
    })
  })

  it('keeps the default retry eligibility: 409 retried, 403 not retried', async () => {
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    const { patch } = await openPatch(harness, file)

    patch?.respond({ status: 409, headers: {} })
    await flush()
    expect(harness.states.at(-1)?.phase).toBe('retrying')

    const head = harness.stack.last
    head?.respond({ status: 200, headers: headHeaders(0, file.size) })
    await flush()
    harness.stack.last?.respond({ status: 403, headers: {} })
    await flush()
    expect(harness.states.at(-1)?.phase).toBe('error')
    expect(harness.states.at(-1)?.error).toMatchObject({ status: 403, resumable: true })
  })

  it('returns to uploading with retryAt cleared when progress arrives on the next attempt', async () => {
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    const { patch } = await openPatch(harness, file)

    patch?.respond({ status: 503, headers: {} })
    await flush()
    expect(harness.states.at(-1)).toMatchObject({ phase: 'retrying', attempt: 1 })
    expect(harness.states.at(-1)?.retryAt).not.toBeNull()

    const head = harness.stack.last
    expect(head?.method).toBe('HEAD')
    head?.respond({ status: 200, headers: headHeaders(0, file.size) })
    await flush()
    const retried = harness.stack.last
    expect(retried?.method).toBe('PATCH')
    retried?.emitProgress(4)
    await vi.advanceTimersByTimeAsync(150)
    expect(harness.states.at(-1)).toMatchObject({ phase: 'uploading', attempt: 1, retryAt: null, sentBytes: 4 })
  })

  it('enters paused on pause and re-HEADs on resume', async () => {
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    const { promise, patch } = await openPatch(harness, file)
    patch?.emitProgress(4)
    await flush()

    await harness.controller.pause()
    expect(harness.states.at(-1)).toMatchObject({ phase: 'paused', sentBytes: 4, retryAt: null })

    await harness.controller.resume()
    await flush()
    expect(harness.states.at(-1)?.phase).toBe('preparing')
    const head = harness.stack.last
    expect(head?.method).toBe('HEAD')
    head?.respond({ status: 200, headers: headHeaders(4, file.size) })
    await flush()
    expect(harness.states.at(-1)?.phase).toBe('uploading')
    expect(harness.stack.last?.headers.get('Upload-Offset')).toBe('4')
    expect(promise).toBeInstanceOf(Promise)
  })

  it('removes the record on cancel and ends cancelled', async () => {
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    const { promise } = await openPatch(harness, file)
    const rejection = expect(promise).rejects.toThrow('upload cancelled')
    const fingerprint = fingerprintFor({ file })
    expect(harness.store.read(fingerprint)).not.toBeNull()

    const cancelled = harness.controller.cancel()
    await flush()
    const terminate = harness.stack.ofMethod('DELETE')[0]
    expect(terminate?.getURL()).toMatch(new RegExp(`${ADMIN_BASE}/${uuidFor(100)}$`))
    terminate?.respond({ status: 204, headers: {} })
    await cancelled
    await flush()

    await rejection
    expect(harness.states.at(-1)?.phase).toBe('cancelled')
    expect(harness.store.read(fingerprint)).toBeNull()
  })
})

describe('resumable upload error handling', () => {
  it('keeps the record and marks authRequired when a request answers 401', async () => {
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    const promise = harness.controller.start(file)
    const rejection = expect(promise).rejects.toThrow(FALLBACK)
    await flush()
    harness.stack.last?.respond({ status: 401, headers: {} })
    await flush()

    await rejection
    expect(harness.states.at(-1)).toMatchObject({
      phase: 'error',
      error: { status: 401, resumable: true, authRequired: true },
    })
    expect(harness.store.read(fingerprintFor({ file }))).not.toBeNull()
  })

  it('removes the record when a request answers 404 or 410', async () => {
    for (const status of [404, 410]) {
      const harness = makeHarness()
      const file = makeFile('a.jpg', 10)
      const promise = harness.controller.start(file)
      const rejection = expect(promise).rejects.toThrow(FALLBACK)
      await flush()
      harness.stack.last?.respond({ status, headers: {} })
      await flush()

      await rejection
      expect(harness.states.at(-1)).toMatchObject({
        phase: 'error',
        error: { status, resumable: false, authRequired: false },
      })
      expect(harness.store.read(fingerprintFor({ file }))).toBeNull()
    }
  })

  it('removes the record when the patch answers 404 or 410', async () => {
    for (const status of [404, 410]) {
      const harness = makeHarness()
      const file = makeFile('a.jpg', 10)
      const fingerprint = fingerprintFor({ file })
      const { patch, promise } = await openPatch(harness, file)
      expect(harness.store.read(fingerprint)).not.toBeNull()

      const rejection = expect(promise).rejects.toThrow(FALLBACK)
      patch?.respond({ status, headers: {} })
      await flush()

      await rejection
      expect(harness.states.at(-1)).toMatchObject({
        phase: 'error',
        error: { status, resumable: false, authRequired: false },
      })
      expect(harness.store.read(fingerprint)).toBeNull()
    }
  })

  it('marks authRequired but keeps the run resumable when create answers 401', async () => {
    const harness = makeHarness()
    harness.failCreateWith(Object.assign(new Error('sign in again'), { name: 'ORPCError', code: 'UNAUTHORIZED' }))
    const file = makeFile('a.jpg', 10)
    const promise = harness.controller.start(file)
    const rejection = expect(promise).rejects.toThrow('sign in again')
    await flush()

    await rejection
    expect(harness.states.at(-1)).toMatchObject({
      phase: 'error',
      error: { status: 401, resumable: true, authRequired: true },
    })
    expect(harness.store.read(fingerprintFor({ file }))).toBeNull()
  })

  it('ends without a record when create rejects with another status', async () => {
    const harness = makeHarness()
    harness.failCreateWith(Object.assign(new Error('too many'), { name: 'ORPCError', code: 'TOO_MANY_REQUESTS' }))
    const file = makeFile('a.jpg', 10)
    const promise = harness.controller.start(file)
    const rejection = expect(promise).rejects.toThrow('too many')
    await flush()

    await rejection
    expect(harness.states.at(-1)).toMatchObject({
      phase: 'error',
      error: { status: 429, resumable: false, authRequired: false },
    })
    expect(harness.store.read(fingerprintFor({ file }))).toBeNull()
  })

  it('ends without a record when the created ticket is invalid', async () => {
    const harness = makeHarness()
    harness.ticketQueue.push(ticketFor(1, { uploadUrl: 'https://elsewhere.example/rpc/tus/admin/' + uuidFor(1) }))
    const file = makeFile('a.jpg', 10)
    const promise = harness.controller.start(file)
    const rejection = expect(promise).rejects.toThrow()
    await flush()

    await rejection
    expect(harness.states.at(-1)).toMatchObject({ phase: 'error', error: { resumable: false } })
    expect(harness.store.read(fingerprintFor({ file }))).toBeNull()
  })

  it('decodes the oRPC error body of a tus DetailedError and falls back otherwise', async () => {
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    const promise = harness.controller.start(file)
    const rejection = expect(promise).rejects.toThrow('sessions.error.csrf')
    await flush()
    harness.stack.last?.respond({
      status: 403,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ json: { defined: true, code: 'FORBIDDEN', message: 'sessions.error.csrf', data: {} } }),
    })
    await flush()
    await rejection
    expect(harness.states.at(-1)?.error?.message).toBe('sessions.error.csrf')

    const fallbackHarness = makeHarness()
    const secondPromise = fallbackHarness.controller.start(file)
    const secondRejection = expect(secondPromise).rejects.toThrow(FALLBACK)
    await flush()
    fallbackHarness.stack.last?.respond({ status: 403, headers: {}, body: '<html>blocked</html>' })
    await flush()
    await secondRejection
    expect(fallbackHarness.states.at(-1)?.error?.message).toBe(FALLBACK)
  })
})

describe('resumable upload create-step restart', () => {
  function makeCreateRetryHarness(rejectedCreates: number): Harness {
    const harness = makeHarness()
    let createAttempts = 0
    harness.controller = createResumableUpload({
      scope: 'admin',
      kind: 'image',
      resume: { key: 'surface-key', intent: { target: 'og' } },
      store: harness.store,
      create: (signal) => {
        harness.createCalls.push(signal)
        createAttempts += 1
        if (createAttempts <= rejectedCreates) {
          return Promise.reject(Object.assign(new Error('sign in again'), { name: 'ORPCError', code: 'UNAUTHORIZED' }))
        }
        return Promise.resolve(ticketFor(createAttempts))
      },
      complete: async (id) => {
        harness.completeCalls.push(id)
        return `completed:${id}`
      },
      fallbackErrorMessage: FALLBACK,
      onState: (state) => {
        harness.states.push(state)
      },
    })
    return harness
  }

  it('restarts from create on resume after a create-time 401 and completes the upload', async () => {
    const harness = makeCreateRetryHarness(1)
    const file = makeFile('a.jpg', 10)
    const promise = harness.controller.start(file)
    const rejection = expect(promise).rejects.toThrow('sign in again')
    await flush()

    expect(harness.createCalls).toHaveLength(1)
    expect(harness.states.at(-1)).toMatchObject({
      phase: 'error',
      uploadId: null,
      attempt: 0,
      error: { status: 401, resumable: true, authRequired: true },
    })
    expect(harness.store.read(fingerprintFor({ file }))).toBeNull()

    await harness.controller.resume()
    await flush()

    expect(harness.createCalls).toHaveLength(2)
    expect(harness.createCalls[1]?.aborted).toBe(false)
    expect(harness.states.at(-1)).toMatchObject({
      phase: 'preparing',
      error: null,
      attempt: 0,
      sentBytes: 0,
      uploadId: uuidFor(2),
    })
    const head = harness.stack.last
    expect(head?.method).toBe('HEAD')
    expect(head?.getURL()).toBe(ticketFor(2).uploadUrl)
    head?.respond({ status: 200, headers: headHeaders(0, file.size) })
    await flush()
    const patch = harness.stack.last
    expect(patch?.method).toBe('PATCH')
    patch?.respond({ status: 204, headers: headHeaders(file.size, file.size) })
    await flush()

    expect(harness.states.at(-1)).toMatchObject({ phase: 'success', error: null })
    expect(harness.completeCalls).toEqual([uuidFor(2)])
    expect(harness.store.read(fingerprintFor({ file }))).toBeNull()
    await rejection
  })

  it('writes the record of the retried ticket before the first head is answered', async () => {
    const harness = makeCreateRetryHarness(1)
    const file = makeFile('a.jpg', 10)
    const promise = harness.controller.start(file)
    const rejection = expect(promise).rejects.toThrow('sign in again')
    await flush()
    expect(harness.store.read(fingerprintFor({ file }))).toBeNull()

    await harness.controller.resume()
    await flush()

    expect(harness.createCalls).toHaveLength(2)
    const stored = harness.store.read(fingerprintFor({ file }))
    expect(stored?.ticket.id).toBe(uuidFor(2))
    expect(stored?.ticket.uploadUrl).toBe(ticketFor(2).uploadUrl)
    const head = harness.stack.last
    expect(head?.method).toBe('HEAD')
    expect(head?.getURL()).toBe(ticketFor(2).uploadUrl)
    head?.respond({ status: 200, headers: headHeaders(0, file.size) })
    await flush()
    const patch = harness.stack.last
    expect(patch?.method).toBe('PATCH')
    patch?.respond({ status: 204, headers: headHeaders(file.size, file.size) })
    await flush()

    expect(harness.states.at(-1)).toMatchObject({ phase: 'success', error: null })
    expect(harness.completeCalls).toEqual([uuidFor(2)])
    expect(harness.store.read(fingerprintFor({ file }))).toBeNull()
    await rejection
  })

  it('starts the next attempt clean when the restarted create rejects with 401 again', async () => {
    const harness = makeCreateRetryHarness(2)
    const file = makeFile('a.jpg', 10)
    const promise = harness.controller.start(file)
    const rejection = expect(promise).rejects.toThrow('sign in again')
    await flush()
    expect(harness.states.at(-1)).toMatchObject({ phase: 'error', error: { authRequired: true } })
    expect(harness.createCalls).toHaveLength(1)

    await harness.controller.resume()
    await flush()
    expect(harness.createCalls).toHaveLength(2)
    expect(harness.states.at(-1)).toMatchObject({
      phase: 'error',
      attempt: 0,
      retryAt: null,
      uploadId: null,
      error: { status: 401, resumable: true, authRequired: true },
    })
    expect(harness.store.read(fingerprintFor({ file }))).toBeNull()

    await harness.controller.resume()
    await flush()
    expect(harness.createCalls).toHaveLength(3)
    const head = harness.stack.last
    expect(head?.getURL()).toBe(ticketFor(3).uploadUrl)
    head?.respond({ status: 200, headers: headHeaders(0, file.size) })
    await flush()
    harness.stack.last?.respond({ status: 204, headers: headHeaders(file.size, file.size) })
    await flush()

    expect(harness.states.at(-1)).toMatchObject({ phase: 'success', error: null })
    expect(harness.completeCalls).toEqual([uuidFor(3)])
    await rejection
  })

  it('ends non-resumable when the restarted create rejects with another status', async () => {
    const windowStub = stubWindow()
    const harness = makeHarness()
    let createAttempts = 0
    harness.controller = createResumableUpload({
      scope: 'admin',
      kind: 'image',
      resume: { key: 'surface-key', intent: { target: 'og' } },
      store: harness.store,
      create: (signal) => {
        harness.createCalls.push(signal)
        createAttempts += 1
        if (createAttempts === 1) {
          return Promise.reject(Object.assign(new Error('sign in again'), { name: 'ORPCError', code: 'UNAUTHORIZED' }))
        }
        return Promise.reject(Object.assign(new Error('forbidden'), { name: 'ORPCError', code: 'FORBIDDEN' }))
      },
      complete: async () => 'done',
      fallbackErrorMessage: FALLBACK,
      onState: (state) => {
        harness.states.push(state)
      },
    })

    const file = makeFile('a.jpg', 10)
    const promise = harness.controller.start(file)
    const rejection = expect(promise).rejects.toThrow('sign in again')
    await flush()
    expect(harness.createCalls).toHaveLength(1)
    expect(harness.states.at(-1)).toMatchObject({ phase: 'error', error: { status: 401, authRequired: true } })
    expect(windowStub.count('online')).toBe(1)

    await harness.controller.resume()
    await flush()

    expect(harness.createCalls).toHaveLength(2)
    expect(harness.states.at(-1)).toMatchObject({
      phase: 'error',
      error: { status: 403, resumable: false, authRequired: false },
    })
    expect(windowStub.count('online')).toBe(0)
    expect(harness.store.read(fingerprintFor({ file }))).toBeNull()

    await harness.controller.resume()
    await flush()
    expect(harness.createCalls).toHaveLength(2)
    expect(harness.stack.ofMethod('HEAD')).toHaveLength(0)
    await rejection
  })

  it('pauses and resumes the restarted attempt like any byte transfer', async () => {
    const harness = makeCreateRetryHarness(1)
    const file = makeFile('a.jpg', 10)
    const promise = harness.controller.start(file)
    const rejection = expect(promise).rejects.toThrow('sign in again')
    await flush()
    expect(harness.states.at(-1)?.phase).toBe('error')

    await harness.controller.resume()
    await flush()
    const head = harness.stack.last
    head?.respond({ status: 200, headers: headHeaders(0, file.size) })
    await flush()
    const patch = harness.stack.last
    expect(patch?.method).toBe('PATCH')
    patch?.emitProgress(4)
    await vi.advanceTimersByTimeAsync(150)
    expect(harness.states.at(-1)).toMatchObject({ phase: 'uploading', sentBytes: 4 })

    await harness.controller.pause()
    expect(harness.states.at(-1)).toMatchObject({ phase: 'paused', sentBytes: 4 })

    await harness.controller.resume()
    await flush()
    const secondHead = harness.stack.last
    expect(secondHead?.method).toBe('HEAD')
    secondHead?.respond({ status: 200, headers: headHeaders(4, file.size) })
    await flush()
    const secondPatch = harness.stack.last
    expect(secondPatch?.headers.get('Upload-Offset')).toBe('4')
    secondPatch?.respond({ status: 204, headers: headHeaders(file.size, file.size) })
    await flush()

    expect(harness.states.at(-1)).toMatchObject({ phase: 'success', sentBytes: file.size })
    expect(harness.completeCalls).toEqual([uuidFor(2)])
    await rejection
  })

  it('cancels the restarted create attempt and deletes a late ticket', async () => {
    const harness = makeHarness()
    const releaseBox: { current: ((ticket: UploadTicket) => void) | null } = { current: null }
    let createAttempts = 0
    harness.controller = createResumableUpload({
      scope: 'admin',
      kind: 'image',
      resume: { key: 'surface-key', intent: { target: 'og' } },
      store: harness.store,
      create: (signal) => {
        harness.createCalls.push(signal)
        createAttempts += 1
        if (createAttempts === 1) {
          return Promise.reject(Object.assign(new Error('sign in again'), { name: 'ORPCError', code: 'UNAUTHORIZED' }))
        }
        return new Promise<UploadTicket>((resolve) => {
          releaseBox.current = resolve
        })
      },
      complete: async () => 'done',
      fallbackErrorMessage: FALLBACK,
      onState: (state) => {
        harness.states.push(state)
      },
    })

    const deleted: { url: string; method: string }[] = []
    await stubFetch(async (url, init) => {
      deleted.push({ url, method: String(init.method) })
      return new Response(null, { status: 204 })
    })

    const file = makeFile('a.jpg', 10)
    const promise = harness.controller.start(file)
    const rejection = expect(promise).rejects.toThrow('sign in again')
    await flush()
    expect(harness.states.at(-1)).toMatchObject({ phase: 'error', error: { authRequired: true } })

    await harness.controller.resume()
    await flush()
    expect(harness.createCalls).toHaveLength(2)
    expect(harness.createCalls[1]?.aborted).toBe(false)
    expect(harness.states.at(-1)?.phase).toBe('preparing')

    const cancelled = harness.controller.cancel()
    await flush()
    expect(harness.createCalls[1]?.aborted).toBe(true)
    expect(harness.states.at(-1)?.phase).toBe('cancelled')

    releaseBox.current?.(ticketFor(2))
    await flush()
    await cancelled
    await rejection
    expect(deleted).toHaveLength(1)
    expect(deleted[0]?.method).toBe('DELETE')
    expect(harness.store.read(fingerprintFor({ file }))).toBeNull()
  })

  it('uploads the identical file object on the restarted attempt', async () => {
    const harness = makeCreateRetryHarness(1)
    const fileBytes = new Uint8Array([1, 2, 3, 4])
    const file = new File([fileBytes], 'a.jpg', { type: 'image/jpeg', lastModified: 1_700_000_000_000 })
    const promise = harness.controller.start(file)
    const rejection = expect(promise).rejects.toThrow('sign in again')
    await flush()
    expect(lastOpenedFile()).toBeNull()

    await harness.controller.resume()
    await flush()

    expect(harness.createCalls).toHaveLength(2)
    expect(lastOpenedFile()).toBe(file)
    const head = harness.stack.last
    expect(head?.method).toBe('HEAD')
    head?.respond({ status: 200, headers: headHeaders(0, file.size) })
    await flush()

    const patch = harness.stack.last
    expect(patch?.method).toBe('PATCH')
    expect(await blobBytesOf(patch?.body)).toEqual(fileBytes)
    patch?.respond({ status: 204, headers: headHeaders(file.size, file.size) })
    await flush()

    expect(harness.states.at(-1)).toMatchObject({ phase: 'success', error: null })
    await rejection
  })
})

describe('resumable upload fingerprint and resume records', () => {
  it('resumes an identical intent from the stored record without calling create', async () => {
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    const ticket = ticketFor(7)
    seedRecord(harness.store, { file, ticket, sentBytes: 6 })

    const promise = harness.controller.start(file)
    await flush()
    expect(harness.createCalls).toHaveLength(0)

    const head = harness.stack.last
    expect(head?.getURL()).toBe(ticket.uploadUrl)
    head?.respond({ status: 200, headers: headHeaders(6, file.size) })
    await flush()

    expect(harness.stack.last?.headers.get('Upload-Offset')).toBe('6')
    const patch = harness.stack.last
    patch?.respond({ status: 204, headers: headHeaders(10, 10) })
    await flush()
    await expect(promise).resolves.toBe('completed:' + ticket.id)
  })

  it('reports the HEAD-acknowledged offset as sentBytes before any progress event', async () => {
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    const ticket = ticketFor(7)
    seedRecord(harness.store, { file, ticket, sentBytes: 6 })

    const promise = harness.controller.start(file)
    await flush()
    expect(harness.createCalls).toHaveLength(0)

    const head = harness.stack.last
    expect(head?.method).toBe('HEAD')
    head?.respond({ status: 200, headers: headHeaders(6, file.size) })
    await flush()

    const patch = harness.stack.last
    expect(patch?.method).toBe('PATCH')
    expect(patch?.headers.get('Upload-Offset')).toBe('6')
    expect(harness.states.at(-1)).toMatchObject({ phase: 'uploading', sentBytes: 6 })

    patch?.emitProgress(2)
    await vi.advanceTimersByTimeAsync(150)
    expect(harness.states.at(-1)).toMatchObject({ phase: 'uploading', sentBytes: 8 })

    patch?.respond({ status: 204, headers: headHeaders(10, 10) })
    await flush()
    await expect(promise).resolves.toBe('completed:' + ticket.id)
  })

  it('does not resume when the intent, metadata or slot changes', async () => {
    const file = makeFile('a.jpg', 10)
    for (const changedIntent of [{ target: 'calendar' }, { target: 'og', extra: 1 }]) {
      const harness = makeHarness({ intent: changedIntent })
      seedRecord(harness.store, { file, ticket: ticketFor(7) })
      void harness.controller.start(file)
      await flush()
      expect(harness.createCalls).toHaveLength(1)
      const head = harness.stack.last
      expect(head?.getURL()).not.toBe(ticketFor(7).uploadUrl)
    }
  })

  it('resumes regardless of intent key order but not of array order', async () => {
    const file = makeFile('a.jpg', 10)
    const intent = { alpha: 1, beta: [1, 2] }
    const seeded = makeHarness({ intent })
    seedRecord(seeded.store, { file, ticket: ticketFor(7), intent })
    void seeded.controller.start(file)
    await flush()
    expect(seeded.createCalls).toHaveLength(0)

    const reordered = makeHarness({ intent: { beta: [1, 2], alpha: 1 } })
    seedRecord(reordered.store, { file, ticket: ticketFor(7), intent })
    void reordered.controller.start(file)
    await flush()
    expect(reordered.createCalls).toHaveLength(0)

    const changedArray = makeHarness({ intent: { alpha: 1, beta: [2, 1] } })
    seedRecord(changedArray.store, { file, ticket: ticketFor(7), intent })
    void changedArray.controller.start(file)
    await flush()
    expect(changedArray.createCalls).toHaveLength(1)
  })

  it('never collides independent keys for the same file', async () => {
    const file = makeFile('a.jpg', 10)
    const first = makeHarness({ key: 'card-1' })
    const { promise } = await openPatch(first, file)
    const firstPatch = first.stack.last
    firstPatch?.respond({ status: 204, headers: headHeaders(file.size, file.size) })
    await flush()
    await expect(promise).resolves.toBeDefined()

    const second = makeHarness({ key: 'card-2' })
    void second.controller.start(file)
    await flush()
    expect(second.createCalls).toHaveLength(1)
  })

  it('rejects corrupt, expired, wrong-version, wrong-origin, wrong-scope and mismatched-id records on read', async () => {
    const file = makeFile('a.jpg', 10)
    const wrongVersionHarness = makeHarness()
    seedRecord(wrongVersionHarness.store, { file, ticket: ticketFor(7), version: 2 })
    const expiredHarness = makeHarness()
    seedRecord(expiredHarness.store, {
      file,
      ticket: ticketFor(7, { expiresAt: new Date(Date.now() - 1_000).toISOString() }),
    })
    const wrongOriginHarness = makeHarness()
    seedRecord(wrongOriginHarness.store, {
      file,
      ticket: ticketFor(7, { uploadUrl: 'https://elsewhere.example/rpc/tus/admin/' + uuidFor(7) }),
    })
    const wrongScopeHarness = makeHarness()
    seedRecord(wrongScopeHarness.store, {
      file,
      ticket: ticketFor(7, { uploadUrl: `${ORIGIN}/rpc/tus/account/setup/${uuidFor(7)}` }),
    })
    const mismatchedIdHarness = makeHarness()
    seedRecord(mismatchedIdHarness.store, {
      file,
      ticket: ticketFor(7, { uploadUrl: `${ORIGIN}${ADMIN_BASE}/${uuidFor(8)}` }),
    })
    const wrongShapeHarness = makeHarness()
    seedRecord(wrongShapeHarness.store, { file, ticket: ticketFor(7), sentBytes: -1 })
    const badChunkHarness = makeHarness()
    seedRecord(badChunkHarness.store, { file, ticket: ticketFor(7, { chunkSize: 0 }) })

    const cases: { name: string; harness: Harness }[] = [
      { name: 'wrong shape', harness: wrongShapeHarness },
      { name: 'bad chunk size', harness: badChunkHarness },
      { name: 'wrong version', harness: wrongVersionHarness },
      { name: 'expired', harness: expiredHarness },
      { name: 'wrong origin', harness: wrongOriginHarness },
      { name: 'wrong scope', harness: wrongScopeHarness },
      { name: 'mismatched id', harness: mismatchedIdHarness },
    ]
    for (const { name, harness } of cases) {
      void harness.controller.start(file)
      await flush()
      expect(harness.createCalls, name).toHaveLength(1)
    }
  })

  it('aborts create on cancel, deletes a late ticket and writes no record', async () => {
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    const releaseBox: { current: ((ticket: UploadTicket) => void) | null } = { current: null }
    harness.controller = createResumableUpload({
      scope: 'admin',
      kind: 'image',
      resume: { key: 'surface-key', intent: { target: 'og' } },
      store: harness.store,
      create: (signal) => {
        harness.createCalls.push(signal)
        return new Promise<UploadTicket>((resolve) => {
          releaseBox.current = resolve
        })
      },
      complete: async () => 'done',
      fallbackErrorMessage: FALLBACK,
      onState: (state) => {
        harness.states.push(state)
      },
    })

    const deleted: { url: string; method: string }[] = []
    await stubFetch(async (url, init) => {
      deleted.push({ url, method: String(init.method) })
      return new Response(null, { status: 204 })
    })

    const promise = harness.controller.start(file)
    const rejection = expect(promise).rejects.toThrow('upload cancelled')
    await flush()
    expect(harness.createCalls[0]?.aborted).toBe(false)

    const cancelled = harness.controller.cancel()
    await flush()
    expect(harness.createCalls[0]?.aborted).toBe(true)

    releaseBox.current?.(ticketFor(1))
    await flush()
    await cancelled
    await rejection
    expect(harness.states.at(-1)?.phase).toBe('cancelled')
    expect(deleted).toHaveLength(1)
    expect(deleted[0]?.method).toBe('DELETE')
    expect(harness.store.read(fingerprintFor({ file }))).toBeNull()
  })

  it('writes the record of the created ticket before the first head is answered', async () => {
    const harness = makeHarness()
    harness.ticketQueue.push(ticketFor(5))
    const file = makeFile('a.jpg', 10)
    const promise = harness.controller.start(file)
    await flush()

    expect(harness.createCalls).toHaveLength(1)
    const stored = harness.store.read(fingerprintFor({ file }))
    expect(stored?.ticket.id).toBe(uuidFor(5))
    const head = harness.stack.last
    expect(head?.method).toBe('HEAD')
    expect(head?.getURL()).toBe(ticketFor(5).uploadUrl)
    head?.respond({ status: 200, headers: headHeaders(0, file.size) })
    await flush()

    const patch = harness.stack.last
    expect(patch?.method).toBe('PATCH')
    patch?.respond({ status: 204, headers: headHeaders(file.size, file.size) })
    await flush()

    expect(harness.states.at(-1)).toMatchObject({ phase: 'success', error: null })
    await expect(promise).resolves.toBe('completed:' + uuidFor(5))
    expect(harness.store.read(fingerprintFor({ file }))).toBeNull()
  })

  it('returns the running promise for the same file and rejects a different file', async () => {
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    const promise = harness.controller.start(file)
    await flush()
    expect(harness.controller.start(file)).toBe(promise)
    await expect(harness.controller.start(makeFile('b.jpg', 10))).rejects.toThrow('another upload')
    expect(harness.states.at(-1)?.phase).not.toBe('error')
  })

  it('replaces the chunk size from the HEAD header before the next PATCH', async () => {
    const harness = makeHarness()
    harness.ticketQueue.push(ticketFor(1, { chunkSize: 64 }))
    const file = makeFile('a.bin', 100, 'application/octet-stream')
    const { patch } = await openPatch(harness, file, 0, { 'X-Kobato-Upload-Chunk-Size': '16' })

    const patchBody = patch?.body
    expect(patchBody).toBeInstanceOf(Blob)
    expect(blobSizeOf(patchBody)).toBe(16)
    expect(harness.store.read(fingerprintFor({ file }))?.ticket.chunkSize).toBe(16)

    patch?.respond({ status: 204, headers: headHeaders(16, 100) })
    await flush()
    expect(blobSizeOf(harness.stack.last?.body)).toBe(16)
  })

  it('stores the acknowledged offset and the fresh Upload-Expires after every patch', async () => {
    const harness = makeHarness()
    const file = makeFile('a.bin', 100, 'application/octet-stream')
    const { patch } = await openPatch(harness, file)
    const fingerprint = fingerprintFor({ file })
    const expires = new Date(Date.now() + 2 * HOUR_MS).toISOString()

    patch?.respond({ status: 204, headers: { 'Upload-Offset': '40', 'Upload-Expires': expires } })
    await flush()
    const record = harness.store.read(fingerprint)
    expect(record?.sentBytes).toBe(40)
    expect(record?.ticket.expiresAt).toBe(expires)
    expect(harness.states.at(-1)).toMatchObject({ phase: 'uploading', sentBytes: 40 })
  })

  it('stores the fresh Upload-Expires from the resume HEAD into the record', async () => {
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    const ticket = ticketFor(7)
    seedRecord(harness.store, { file, ticket, sentBytes: 6 })

    const promise = harness.controller.start(file)
    await flush()
    expect(harness.createCalls).toHaveLength(0)

    const expires = new Date(Date.now() + 2 * HOUR_MS).toISOString()
    const head = harness.stack.last
    expect(head?.method).toBe('HEAD')
    expect(head?.getURL()).toBe(ticket.uploadUrl)
    head?.respond({ status: 200, headers: headHeaders(6, file.size, { 'Upload-Expires': expires }) })
    await flush()
    expect(harness.store.read(fingerprintFor({ file }))?.ticket.expiresAt).toBe(expires)

    const patch = harness.stack.last
    expect(patch?.method).toBe('PATCH')
    patch?.respond({ status: 204, headers: headHeaders(10, 10) })
    await flush()
    await expect(promise).resolves.toBe('completed:' + ticket.id)
  })
})

describe('resumable upload completion reconciliation', () => {
  interface ReconciliationHarness {
    harness: Harness
    file: File
    fingerprint: string
    rejectComplete: (error: Error) => void
  }

  async function makeFailingCompletion(file: File): Promise<ReconciliationHarness> {
    const harness = makeHarness()
    let rejectComplete: (error: Error) => void = () => undefined
    let completeAttempts = 0
    harness.controller = createResumableUpload({
      scope: 'admin',
      kind: 'image',
      resume: { key: 'surface-key', intent: { target: 'og' } },
      store: harness.store,
      create: async () => ticketFor(50),
      complete: (id) => {
        harness.completeCalls.push(id)
        completeAttempts += 1
        if (completeAttempts === 1) {
          return new Promise<unknown>((_resolve, reject) => {
            rejectComplete = reject
          })
        }
        return Promise.resolve(`recovered:${id}`)
      },
      fallbackErrorMessage: FALLBACK,
      onState: (state) => {
        harness.states.push(state)
      },
    })
    const { patch } = await openPatch(harness, file)
    patch?.respond({ status: 204, headers: headHeaders(file.size, file.size) })
    await flush()
    expect(harness.states.at(-1)?.phase).toBe('processing')
    return { harness, file, fingerprint: fingerprintFor({ file }), rejectComplete }
  }
  it('removes the record when the probe answers 404', async () => {
    await stubFetch(async () => new Response(null, { status: 404 }))
    const { harness, fingerprint, rejectComplete } = await makeFailingCompletion(makeFile('a.jpg', 10))
    rejectComplete(new Error('processing failed'))
    await flush()

    expect(harness.states.at(-1)).toMatchObject({
      phase: 'error',
      error: { message: 'processing failed', resumable: false, authRequired: false },
    })
    expect(harness.store.read(fingerprint)).toBeNull()
  })

  it('retries the completion directly when the probe reports a complete upload', async () => {
    await stubFetch(
      async () => new Response(null, { status: 200, headers: { 'Upload-Offset': '10', 'Upload-Length': '10' } }),
    )
    const { harness, fingerprint, rejectComplete } = await makeFailingCompletion(makeFile('a.jpg', 10))
    rejectComplete(new Error('processing failed'))
    await flush()

    expect(harness.states.at(-1)).toMatchObject({ phase: 'error', error: { resumable: true } })
    expect(harness.store.read(fingerprint)).not.toBeNull()
    expect(harness.completeCalls).toHaveLength(1)

    await harness.controller.resume()
    await flush()
    expect(harness.completeCalls).toHaveLength(2)
    expect(harness.states.at(-1)?.phase).toBe('success')
    expect(harness.store.read(fingerprint)).toBeNull()
  })

  it('re-enters the byte transfer from the probe offset when the upload is incomplete', async () => {
    await stubFetch(
      async () => new Response(null, { status: 200, headers: { 'Upload-Offset': '4', 'Upload-Length': '10' } }),
    )
    const file = makeFile('a.jpg', 10)
    const { harness, rejectComplete } = await makeFailingCompletion(file)
    rejectComplete(new Error('processing failed'))
    await flush()

    await harness.controller.resume()
    await flush()
    const head = harness.stack.last
    expect(head?.method).toBe('HEAD')
    head?.respond({ status: 200, headers: headHeaders(4, file.size) })
    await flush()
    expect(harness.stack.last?.headers.get('Upload-Offset')).toBe('4')
  })

  it('marks authRequired when the probe answers 401 and keeps the record', async () => {
    await stubFetch(async () => new Response(null, { status: 401 }))
    const { harness, fingerprint, rejectComplete } = await makeFailingCompletion(makeFile('a.jpg', 10))
    rejectComplete(new Error('processing failed'))
    await flush()

    expect(harness.states.at(-1)).toMatchObject({
      phase: 'error',
      error: { resumable: true, authRequired: true },
    })
    expect(harness.store.read(fingerprint)).not.toBeNull()
  })

  it('keeps the record when the probe fails on the network', async () => {
    await stubFetch(async () => {
      throw new Error('offline')
    })
    const { harness, fingerprint, rejectComplete } = await makeFailingCompletion(makeFile('a.jpg', 10))
    rejectComplete(new Error('processing failed'))
    await flush()

    expect(harness.states.at(-1)).toMatchObject({ phase: 'error', error: { resumable: true, authRequired: false } })
    expect(harness.store.read(fingerprint)).not.toBeNull()
  })

  it('bounds the probe by the control request timeout', async () => {
    await stubFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(new Error('aborted'))
          })
        }),
    )
    const { harness, rejectComplete } = await makeFailingCompletion(makeFile('a.jpg', 10))
    rejectComplete(new Error('processing failed'))
    await vi.advanceTimersByTimeAsync(30_000)
    await flush()

    expect(harness.states.at(-1)).toMatchObject({ phase: 'error', error: { resumable: true } })
  })
  it('treats a redirecting probe as a failure without requesting the other origin', async () => {
    const calls: { url: string; redirect: unknown }[] = []
    await stubFetch(async (url, init) => {
      calls.push({ url, redirect: init.redirect })
      return new Response(null, {
        status: 302,
        headers: { Location: 'https://elsewhere.example/rpc/tus/admin/' + uuidFor(50) },
      })
    })
    const file = makeFile('a.jpg', 10)
    const { harness, rejectComplete } = await makeFailingCompletion(file)
    rejectComplete(new Error('processing failed'))
    await flush()

    expect(calls).toHaveLength(1)
    expect(calls[0]?.redirect).toBe('manual')
    expect(calls[0]?.url).toBe(ticketFor(50).uploadUrl)
    expect(harness.states.at(-1)).toMatchObject({
      phase: 'error',
      error: { resumable: true, authRequired: false },
    })
    expect(harness.store.read(fingerprintFor({ file }))).not.toBeNull()
  })
})

describe('resumable upload online listener', () => {
  it('resumes from the server offset on online while the file is retained', async () => {
    const windowStub = stubWindow()
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    await openPatch(harness, file)
    expect(windowStub.count('online')).toBe(0)

    windowStub.dispatch('online')
    await flush()
    expect(harness.stack.ofMethod('HEAD')).toHaveLength(1)

    harness.stack.last?.respond({ status: 403, headers: {} })
    await flush()
    expect(harness.states.at(-1)).toMatchObject({
      phase: 'error',
      error: { status: 403, resumable: true, authRequired: false },
    })
    expect(windowStub.count('online')).toBe(1)

    windowStub.dispatch('online')
    await flush()
    expect(harness.stack.ofMethod('HEAD')).toHaveLength(2)

    harness.stack.last?.respond({ status: 200, headers: headHeaders(6, file.size) })
    await flush()
    expect(harness.stack.last?.headers.get('Upload-Offset')).toBe('6')
  })

  it('does nothing on online when the file was released or the state is not resumable', async () => {
    const windowStub = stubWindow()
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    const promise = harness.controller.start(file)
    const rejection = expect(promise).rejects.toThrow(FALLBACK)
    await flush()
    harness.stack.last?.respond({ status: 404, headers: {} })
    await flush()
    await rejection

    expect(harness.states.at(-1)).toMatchObject({ phase: 'error', error: { resumable: false } })
    expect(windowStub.count('online')).toBe(0)

    windowStub.dispatch('online')
    await flush()
    expect(harness.stack.ofMethod('HEAD')).toHaveLength(1)
    expect(harness.states.at(-1)?.phase).toBe('error')
  })

  it('auto-resumes from create on online after a create-time 401', async () => {
    const windowStub = stubWindow()
    const harness = makeHarness()
    let createAttempts = 0
    harness.controller = createResumableUpload({
      scope: 'admin',
      kind: 'image',
      resume: { key: 'surface-key', intent: { target: 'og' } },
      store: harness.store,
      create: (signal) => {
        harness.createCalls.push(signal)
        createAttempts += 1
        if (createAttempts === 1) {
          return Promise.reject(Object.assign(new Error('sign in again'), { name: 'ORPCError', code: 'UNAUTHORIZED' }))
        }
        return Promise.resolve(ticketFor(2))
      },
      complete: async (id) => {
        harness.completeCalls.push(id)
        return `completed:${id}`
      },
      fallbackErrorMessage: FALLBACK,
      onState: (state) => {
        harness.states.push(state)
      },
    })

    const file = makeFile('a.jpg', 10)
    const promise = harness.controller.start(file)
    const rejection = expect(promise).rejects.toThrow('sign in again')
    await flush()
    expect(harness.createCalls).toHaveLength(1)
    expect(harness.states.at(-1)).toMatchObject({ phase: 'error', error: { authRequired: true } })
    expect(windowStub.count('online')).toBe(1)

    windowStub.dispatch('online')
    await flush()

    expect(harness.createCalls).toHaveLength(2)
    expect(harness.states.at(-1)).toMatchObject({
      phase: 'preparing',
      error: null,
      uploadId: uuidFor(2),
    })
    expect(windowStub.count('online')).toBe(0)
    const head = harness.stack.last
    expect(head?.method).toBe('HEAD')
    expect(head?.getURL()).toBe(ticketFor(2).uploadUrl)
    head?.respond({ status: 200, headers: headHeaders(0, file.size) })
    await flush()

    const patch = harness.stack.last
    expect(patch?.method).toBe('PATCH')
    patch?.respond({ status: 204, headers: headHeaders(file.size, file.size) })
    await flush()

    expect(harness.states.at(-1)).toMatchObject({ phase: 'success', error: null })
    expect(harness.completeCalls).toEqual([uuidFor(2)])
    expect(windowStub.count('online')).toBe(0)
    await rejection

    windowStub.dispatch('online')
    await flush()
    expect(harness.createCalls).toHaveLength(2)
    expect(harness.stack.ofMethod('HEAD')).toHaveLength(1)
  })

  it('removes the listener when the run leaves the error state', async () => {
    const windowStub = stubWindow()
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    await openPatch(harness, file)
    harness.stack.last?.respond({ status: 403, headers: {} })
    await flush()
    expect(windowStub.count('online')).toBe(1)

    await harness.controller.resume()
    await flush()
    expect(windowStub.count('online')).toBe(0)

    windowStub.dispatch('online')
    await flush()
    expect(harness.stack.ofMethod('HEAD')).toHaveLength(2)
  })

  it('removes the listener on cancel', async () => {
    const windowStub = stubWindow()
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    await openPatch(harness, file)
    harness.stack.last?.respond({ status: 403, headers: {} })
    await flush()
    expect(windowStub.count('online')).toBe(1)

    const cancelled = harness.controller.cancel()
    await flush()
    harness.stack.ofMethod('DELETE')[0]?.respond({ status: 204, headers: {} })
    await cancelled
    expect(windowStub.count('online')).toBe(0)

    windowStub.dispatch('online')
    await flush()
    expect(harness.states.at(-1)?.phase).toBe('cancelled')
    expect(harness.store.read(fingerprintFor({ file }))).toBeNull()
  })
})

describe('resumable upload repeated start', () => {
  it('replaces a paused run when a different file is started and rejects the old promise', async () => {
    const harness = makeHarness()
    const first = makeFile('a.jpg', 10)
    const firstPromise = harness.controller.start(first)
    const firstRejection = expect(firstPromise).rejects.toThrow('upload replaced by a new upload')
    await flush()
    await harness.controller.pause()
    expect(harness.states.at(-1)?.phase).toBe('paused')

    const second = makeFile('b.jpg', 12)
    const secondPromise = harness.controller.start(second)
    secondPromise.catch(() => undefined)
    await flush()
    await firstRejection

    expect(harness.states.at(-1)).toMatchObject({ phase: 'preparing', fileName: 'b.jpg', totalBytes: 12 })
    expect(harness.createCalls).toHaveLength(2)
    expect(harness.stack.last?.getURL()).not.toBe(harness.stack.ofMethod('HEAD')[0]?.getURL())
  })
})
describe('resumable upload controller disposal', () => {
  it('detaches the online listener on dispose and a later online event starts nothing', async () => {
    const windowStub = stubWindow()
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    await openPatch(harness, file)
    harness.stack.last?.respond({ status: 403, headers: {} })
    await flush()
    expect(windowStub.count('online')).toBe(1)
    expect(harness.states.at(-1)).toMatchObject({ phase: 'error', error: { resumable: true } })

    harness.controller.dispose()
    expect(windowStub.count('online')).toBe(0)

    const headsBefore = harness.stack.ofMethod('HEAD').length
    windowStub.dispatch('online')
    await flush()
    expect(harness.stack.ofMethod('HEAD')).toHaveLength(headsBefore)
    expect(harness.states.at(-1)?.phase).toBe('error')

    await expect(harness.controller.start(file)).rejects.toThrow('the upload controller is disposed')
    await harness.controller.resume()
    await harness.controller.cancel()
    await flush()
    expect(harness.states.at(-1)?.phase).toBe('error')
    expect(harness.stack.ofMethod('HEAD')).toHaveLength(headsBefore)
  })

  it('aborts the in-flight request without a DELETE and keeps the record on dispose', async () => {
    const windowStub = stubWindow()
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    const { promise } = await openPatch(harness, file)
    const fingerprint = fingerprintFor({ file })
    expect(harness.store.read(fingerprint)).not.toBeNull()
    const patch = harness.stack.last
    expect(patch?.method).toBe('PATCH')

    harness.controller.dispose()
    await flush()
    expect(patch?.aborted).toBe(true)
    expect(harness.stack.ofMethod('DELETE')).toHaveLength(0)
    expect(harness.store.read(fingerprint)).not.toBeNull()
    expect(windowStub.count('online')).toBe(0)

    patch?.respond({ status: 204, headers: headHeaders(file.size, file.size) })
    await flush()
    expect(harness.completeCalls).toHaveLength(0)
    expect(harness.states.at(-1)?.phase).toBe('uploading')
    await expect(promise).rejects.toThrow('the upload controller is disposed')
  })
})

describe('resumable upload pending list', () => {
  it('lists records of the surface scope and key and discards even when the DELETE fails', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const file = makeFile('pending.jpg', 10)
    const controller = createResumableUpload({
      scope: 'admin',
      kind: 'image',
      resume: { key: 'pending-list-key', intent: { target: 'og' } },
      create: async () => ticketFor(300),
      complete: async () => 'done',
      fallbackErrorMessage: FALLBACK,
    })
    const otherController = createResumableUpload({
      scope: 'admin',
      kind: 'image',
      resume: { key: 'pending-other-key', intent: { target: 'og' } },
      create: async () => ticketFor(301),
      complete: async () => 'done',
      fallbackErrorMessage: FALLBACK,
    })

    void controller.start(file)
    await flush()
    stack.last?.respond({ status: 200, headers: headHeaders(0, file.size) })
    await flush()
    stack.last?.respond({ status: 204, headers: headHeaders(4, file.size) })
    await flush()
    await controller.pause()

    void otherController.start(file)
    await flush()

    const pending = listPendingResumableUploads({ scope: 'admin', key: 'pending-list-key' })
    expect(pending).toHaveLength(1)
    expect(pending[0]?.ticket.id).toBe(uuidFor(300))
    expect(pending[0]?.sentBytes).toBe(4)
    expect(listPendingResumableUploads({ scope: 'admin', key: 'pending-other-key' })).toHaveLength(1)

    const stubbed = vi.fn(async () => {
      throw new Error('delete failed')
    })
    vi.stubGlobal('fetch', stubbed)

    await discardResumableUpload(pending[0])

    expect(stubbed).toHaveBeenCalledTimes(1)
    expect(listPendingResumableUploads({ scope: 'admin', key: 'pending-list-key' })).toHaveLength(0)
    expect(listPendingResumableUploads({ scope: 'admin', key: 'pending-other-key' })).toHaveLength(1)
  })
})

describe('isUploadBusyPhase', () => {
  it('marks preparing, uploading, retrying and processing as busy', () => {
    for (const phase of ['preparing', 'uploading', 'retrying', 'processing'] as const) {
      expect(isUploadBusyPhase(phase)).toBe(true)
    }
    for (const phase of ['idle', 'paused', 'success', 'error', 'cancelled'] as const) {
      expect(isUploadBusyPhase(phase)).toBe(false)
    }
  })
})

describe('resumable upload csrf guard', () => {
  it('stamps exactly one csrf value per tus request and refreshes it per request', async () => {
    setCsrfToken('token-a')
    const harness = makeHarness()
    const file = makeFile('a.jpg', 10)
    const promise = harness.controller.start(file)
    await flush()

    expect(harness.createCalls).toHaveLength(1)
    const head = harness.stack.last
    expect(head?.method).toBe('HEAD')
    expect(head?.getHeader('X-CSRF-Token')).toBe('token-a')
    head?.respond({ status: 200, headers: headHeaders(0, file.size) })
    setCsrfToken('token-b')
    await flush()

    const patch = harness.stack.last
    expect(patch?.method).toBe('PATCH')
    expect(patch?.getHeader('X-CSRF-Token')).toBe('token-b')
    patch?.respond({ status: 204, headers: headHeaders(file.size, file.size) })
    await flush()

    expect(harness.states.at(-1)).toMatchObject({ phase: 'success' })
    await expect(promise).resolves.toBe(`completed:${harness.completeCalls[0]}`)

    const secondFile = makeFile('b.jpg', 10)
    const second = harness.controller.start(secondFile)
    const rejection = expect(second).rejects.toThrow('upload cancelled')
    await flush()
    const secondHead = harness.stack.last
    expect(secondHead?.method).toBe('HEAD')
    expect(secondHead?.getHeader('X-CSRF-Token')).toBe('token-b')
    secondHead?.respond({ status: 200, headers: headHeaders(0, secondFile.size) })
    await flush()
    const secondPatch = harness.stack.last
    expect(secondPatch?.method).toBe('PATCH')
    expect(secondPatch?.getHeader('X-CSRF-Token')).toBe('token-b')

    const cancelled = harness.controller.cancel()
    await flush()
    const terminate = harness.stack.ofMethod('DELETE')[0]
    expect(terminate?.getHeader('X-CSRF-Token')).toBe('token-b')
    terminate?.respond({ status: 204, headers: {} })
    await cancelled
    await rejection
    expect(harness.states.at(-1)?.phase).toBe('cancelled')
  })
})
