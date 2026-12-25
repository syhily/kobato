import type { AdminUploadCreateInput } from '@kobato/api/contracts/admin/uploads'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { BlogSession } from '@kobato/server/domains/identity/types'
import type { Env } from '@kobato/server/http/hono-env'

import { BACKUP_FILE_MAX_BYTES } from '@kobato/api/contracts/account/setup'
import {
  TUS_BASE_PATHS,
  TUS_VERSION,
  UPLOAD_INCOMPLETE_TTL_MS,
  UPLOAD_TURN_WAIT_MS,
  uploadChunkSize,
} from '@kobato/api/contracts/primitives'
import { limitsDefaults } from '@kobato/api/floor/settings/sections/limits'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { clearCapturedLogs, capturedLogs } from '@kobato/server/infra/logger'
import { clearRateLimits } from '@kobato/server/infra/rate-limit'
import {
  createStagedUpload,
  readStagedUpload,
  type StagedUploadRecord,
} from '@kobato/server/infra/uploads/staged-uploads'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { adminSession, authorSession, emptySession } from '@kobato/server/tests/utils/session'
import {
  MIB,
  STAGED_UPLOADS_T0 as T0,
  adminUploadPayload,
  armStagedUploadsForTests,
  bytes,
  disarmStagedUploadsForTests,
  gatedStream,
  holdStagedUploadTurn,
  stagedDataSize,
  streamOf,
} from '@kobato/server/tests/utils/staged-uploads'
import { createRpcApp, rpcFailure } from '@kobato/server/tests/utils/tus-harness'
import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const db = getTestDb()

const UUID = '0123456789abcdef0123456789abcdef0123'

let uploadsRoot: string

beforeEach(async () => {
  await clearAllTables(db)
  clearRateLimits()
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  uploadsRoot = await armStagedUploadsForTests()
})

afterEach(async () => {
  await disarmStagedUploadsForTests(uploadsRoot)
})

function appFor(session: BlogSession): { app: Hono<Env>; csrf: string } {
  const { app, csrf } = createRpcApp(db, session)
  return { app, csrf: csrf['x-csrf-token'] }
}

interface TusCall {
  headers?: Record<string, string | undefined>
  body?: ReadableStream<Uint8Array>
  signal?: AbortSignal
}

async function tusFetch(
  app: Hono<Env>,
  method: 'HEAD' | 'PATCH' | 'DELETE' | 'OPTIONS' | 'GET' | 'POST',
  path: string,
  init: TusCall = {},
): Promise<Response> {
  const request = new Request(`http://localhost${path}`, {
    method,
    headers:
      init.headers === undefined ? undefined : new Headers(testFixture<Record<string, string>>({ ...init.headers })),
    ...(init.body === undefined ? {} : { body: init.body, duplex: 'half' }),
    ...(init.signal === undefined ? {} : { signal: init.signal }),
  } satisfies RequestInit & { duplex?: 'half' })
  return app.request(request)
}

function tusHeaders(overrides: Record<string, string | undefined> = {}): Record<string, string | undefined> {
  return { 'Tus-Resumable': TUS_VERSION, 'X-CSRF-Token': 'ignored', ...overrides }
}

async function seedUpload(ownerKey = '1', byteLength = 1024): Promise<StagedUploadRecord> {
  return createStagedUpload({ scope: 'admin', ownerKey, payload: adminUploadPayload(byteLength) })
}

const EXPECTED_EXPIRES = new Date(T0.getTime() + UPLOAD_INCOMPLETE_TTL_MS).toUTCString()

describe('tus wire — procedure errors keep the protocol headers', () => {
  it('answers 401 for an unauthenticated PATCH with the error body', async () => {
    const { app, csrf } = appFor(emptySession())
    clearCapturedLogs()

    const res = await tusFetch(app, 'PATCH', `/rpc/tus/admin/${UUID}`, {
      headers: tusHeaders({
        'X-CSRF-Token': csrf,
        'Content-Type': 'application/offset+octet-stream',
        'Upload-Offset': '0',
      }),
      body: streamOf([bytes(4)]),
    })

    expect(res.status).toBe(401)
    expect(res.headers.get('tus-resumable')).toBe(TUS_VERSION)
    expect(await rpcFailure(res)).toEqual({ code: 'UNAUTHORIZED', messageKey: 'error.api.unauthorized' })
  })

  it('answers 401 for an unauthenticated DELETE', async () => {
    const { app, csrf } = appFor(emptySession())

    const res = await tusFetch(app, 'DELETE', `/rpc/tus/admin/${UUID}`, {
      headers: tusHeaders({ 'X-CSRF-Token': csrf }),
    })

    expect(res.status).toBe(401)
    expect(res.headers.get('tus-resumable')).toBe(TUS_VERSION)
    expect(await rpcFailure(res)).toEqual({ code: 'UNAUTHORIZED', messageKey: 'error.api.unauthorized' })
  })

  it('answers 403 without a CSRF token', async () => {
    const { app } = appFor(adminSession())

    const res = await tusFetch(app, 'DELETE', `/rpc/tus/admin/${UUID}`, { headers: { 'Tus-Resumable': TUS_VERSION } })

    expect(res.status).toBe(403)
    expect(res.headers.get('tus-resumable')).toBe(TUS_VERSION)
    expect(await rpcFailure(res)).toEqual({ code: 'FORBIDDEN', messageKey: 'error.api.csrfFailed' })
  })

  it.each(['PATCH', 'DELETE'] as const)('answers 404 notFound for another owner on %s', async (method) => {
    const { app, csrf } = appFor(authorSession())
    const record = await seedUpload('1')

    const res = await tusFetch(app, method, `/rpc/tus/admin/${record.id}`, {
      headers: tusHeaders({
        'X-CSRF-Token': csrf,
        'Content-Type': 'application/offset+octet-stream',
        'Upload-Offset': '0',
      }),
      body: method === 'PATCH' ? streamOf([bytes(4)]) : undefined,
    })

    expect(res.status).toBe(404)
    expect(res.headers.get('tus-resumable')).toBe(TUS_VERSION)
    expect(await rpcFailure(res)).toEqual({ code: 'NOT_FOUND', messageKey: 'uploads.error.notFound' })
  })

  it('answers 404 notFound for another scope on DELETE', async () => {
    const { app, csrf } = appFor(adminSession())
    const setupRecord = await createStagedUpload({
      scope: 'account-setup',
      ownerKey: '1',
      payload: adminUploadPayload(64),
    })

    const res = await tusFetch(app, 'DELETE', `/rpc/tus/admin/${setupRecord.id}`, {
      headers: tusHeaders({ 'X-CSRF-Token': csrf }),
    })

    expect(res.status).toBe(404)
    expect(res.headers.get('tus-resumable')).toBe(TUS_VERSION)
    expect(await rpcFailure(res)).toEqual({ code: 'NOT_FOUND', messageKey: 'uploads.error.notFound' })
  })

  it('answers a bodyless 404 for another scope on HEAD', async () => {
    const { app, csrf } = appFor(adminSession())
    const setupRecord = await createStagedUpload({
      scope: 'account-setup',
      ownerKey: '1',
      payload: adminUploadPayload(64),
    })

    const res = await tusFetch(app, 'HEAD', `/rpc/tus/admin/${setupRecord.id}`, {
      headers: tusHeaders({ 'X-CSRF-Token': csrf }),
    })

    expect(res.status).toBe(404)
    expect(res.headers.get('tus-resumable')).toBe(TUS_VERSION)
    expect(await res.text()).toBe('')
  })

  it('answers 410 gone once the upload expired', async () => {
    const { app, csrf } = appFor(adminSession())
    const record = await seedUpload()
    vi.setSystemTime(T0.getTime() + UPLOAD_INCOMPLETE_TTL_MS + 60_000)

    const res = await tusFetch(app, 'DELETE', `/rpc/tus/admin/${record.id}`, {
      headers: tusHeaders({ 'X-CSRF-Token': csrf }),
    })

    expect(res.status).toBe(410)
    expect(res.headers.get('tus-resumable')).toBe(TUS_VERSION)
    expect(await rpcFailure(res)).toEqual({ code: 'GONE', messageKey: 'uploads.error.expired' })
  })
})

describe('tus wire — plugin short answers', () => {
  it('answers OPTIONS with the capability headers at the base path and an upload id', async () => {
    const { app } = appFor(adminSession())

    for (const path of [TUS_BASE_PATHS.admin, `${TUS_BASE_PATHS.admin}/${UUID}`]) {
      const res = await tusFetch(app, 'OPTIONS', path)
      expect(res.status).toBe(204)
      expect(res.headers.get('tus-version')).toBe(TUS_VERSION)
      expect(res.headers.get('tus-extension')).toBe('termination,expiration')
      expect(res.headers.get('tus-max-size')).toBe(String(BACKUP_FILE_MAX_BYTES))
      expect(await res.text()).toBe('')
    }
  })

  it('answers 412 when Tus-Resumable is missing or unsupported', async () => {
    const { app } = appFor(adminSession())

    for (const headers of [{ 'X-CSRF-Token': 'ignored' }, { 'Tus-Resumable': '0.2.2' }]) {
      const res = await tusFetch(app, 'HEAD', `/rpc/tus/admin/${UUID}`, { headers })
      expect(res.status).toBe(412)
      expect(res.headers.get('tus-version')).toBe(TUS_VERSION)
      expect(res.headers.get('tus-resumable')).toBe(TUS_VERSION)
    }
  })

  it('answers 415 when a PATCH misses the octet-stream content type', async () => {
    const { app } = appFor(adminSession())

    const res = await tusFetch(app, 'PATCH', `/rpc/tus/admin/${UUID}`, {
      headers: { 'Tus-Resumable': TUS_VERSION, 'Upload-Offset': '0' },
      body: streamOf([bytes(4)]),
    })

    expect(res.status).toBe(415)
    expect(res.headers.get('tus-resumable')).toBe(TUS_VERSION)
  })

  it('answers 400 when a PATCH carries a missing or invalid Upload-Offset', async () => {
    const { app } = appFor(adminSession())

    for (const offset of [undefined, 'nope', '-1']) {
      const res = await tusFetch(app, 'PATCH', `/rpc/tus/admin/${UUID}`, {
        headers: tusHeaders({ 'Content-Type': 'application/offset+octet-stream', 'Upload-Offset': offset }),
        body: streamOf([bytes(4)]),
      })
      expect(res.status).toBe(400)
      expect(res.headers.get('tus-resumable')).toBe(TUS_VERSION)
    }
  })

  it('falls through for a non-UUID id and an unsupported verb', async () => {
    const { app } = appFor(adminSession())

    const garbage = await tusFetch(app, 'POST', '/rpc/tus/admin/short', { headers: tusHeaders() })
    expect(garbage.status).toBe(404)

    const verb = await tusFetch(app, 'GET', `/rpc/tus/admin/${UUID}`, { headers: tusHeaders() })
    expect(verb.status).toBe(404)
  })
})

describe('tus wire — success shapes', () => {
  it('answers HEAD with the offset, length, chunk size, expiry and no-store', async () => {
    const { app, csrf } = appFor(adminSession())
    const record = await seedUpload()

    const res = await tusFetch(app, 'HEAD', `/rpc/tus/admin/${record.id}`, {
      headers: tusHeaders({ 'X-CSRF-Token': csrf }),
    })

    expect(res.status).toBe(200)
    expect(res.headers.get('upload-offset')).toBe('0')
    expect(res.headers.get('upload-length')).toBe('1024')
    expect(res.headers.get('x-kobato-upload-chunk-size')).toBe(
      String(uploadChunkSize(limitsDefaults.maxRequestBodySize)),
    )
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('tus-resumable')).toBe(TUS_VERSION)
    expect(res.headers.get('upload-expires')).toBe(EXPECTED_EXPIRES)
    expect(await res.text()).toBe('')
  })

  it('answers PATCH with the new offset and the advanced expiry and no body', async () => {
    const { app, csrf } = appFor(adminSession())
    const record = await seedUpload('1', 4096)

    const res = await tusFetch(app, 'PATCH', `/rpc/tus/admin/${record.id}`, {
      headers: tusHeaders({
        'Content-Type': 'application/offset+octet-stream',
        'Upload-Offset': '0',
        'X-CSRF-Token': csrf,
      }),
      body: streamOf([bytes(1024)]),
    })

    expect(res.status).toBe(204)
    expect(res.headers.get('upload-offset')).toBe('1024')
    expect(res.headers.get('upload-expires')).toBe(EXPECTED_EXPIRES)
    expect(res.headers.get('tus-resumable')).toBe(TUS_VERSION)
    expect(await res.text()).toBe('')
    expect(await stagedDataSize(record.id)).toBe(1024)
  })

  it('answers DELETE with 204 and removes the record', async () => {
    const { app, csrf } = appFor(adminSession())
    const record = await seedUpload()

    const res = await tusFetch(app, 'DELETE', `/rpc/tus/admin/${record.id}`, {
      headers: tusHeaders({ 'X-CSRF-Token': csrf }),
    })

    expect(res.status).toBe(204)
    expect(res.headers.get('tus-resumable')).toBe(TUS_VERSION)
    expect(await res.text()).toBe('')
    expect(await readStagedUpload(record.id)).toBeNull()
  })

  it('refreshes the HEAD chunk size after the body limit was lowered', async () => {
    const { app, csrf } = appFor(adminSession())
    const record = await seedUpload()

    const before = await tusFetch(app, 'HEAD', `/rpc/tus/admin/${record.id}`, {
      headers: tusHeaders({ 'X-CSRF-Token': csrf }),
    })
    expect(before.headers.get('x-kobato-upload-chunk-size')).toBe(
      String(uploadChunkSize(limitsDefaults.maxRequestBodySize)),
    )

    setBlogSettingsBundleForTests(
      testFixture<BlogSettingsBundle>({
        ...TEST_BLOG_SETTINGS_BUNDLE,
        limits: { ...limitsDefaults, maxRequestBodySize: MIB },
      }),
    )

    const after = await tusFetch(app, 'HEAD', `/rpc/tus/admin/${record.id}`, {
      headers: tusHeaders({ 'X-CSRF-Token': csrf }),
    })
    expect(after.headers.get('x-kobato-upload-chunk-size')).toBe(String(MIB))
  })
})

describe('tus wire — request body limit', () => {
  it.each([1024, MIB - 1, MIB, 100 * MIB] as const)(
    'refuses a PATCH whose Content-Length passes the %s request body limit before any byte is read',
    async (limit) => {
      const { app, csrf } = appFor(adminSession())
      setBlogSettingsBundleForTests(
        testFixture<BlogSettingsBundle>({
          ...TEST_BLOG_SETTINGS_BUNDLE,
          limits: { ...limitsDefaults, maxRequestBodySize: limit },
        }),
      )
      const record = await seedUpload('1', 8 * MIB)

      const request = new Request(
        `http://localhost/rpc/tus/admin/${record.id}`,
        testFixture<RequestInit>({
          method: 'PATCH',
          headers: new Headers({
            'Tus-Resumable': TUS_VERSION,
            'Content-Type': 'application/offset+octet-stream',
            'Upload-Offset': '0',
            'X-CSRF-Token': csrf,
            'Content-Length': String(limit + 1),
          }),
          body: streamOf([bytes(limit + 1)]),
          duplex: 'half',
        }),
      )

      const res = await app.request(request)

      expect(res.status).toBe(413)
      const body = testFixture<{ error: { code: string; descriptor: { messageKey: string } } }>(await res.json())
      expect(body.error.code).toBe('PAYLOAD_TOO_LARGE')
      expect(body.error.descriptor.messageKey).toBe('error.api.payloadTooLarge')
      expect(await stagedDataSize(record.id)).toBe(0)
    },
  )

  it('answers 413 overLength before the offset conflict when Content-Length passes the declared length', async () => {
    const { app, csrf } = appFor(adminSession())
    const record = await seedUpload('1', 64)

    const res = await tusFetch(app, 'PATCH', `/rpc/tus/admin/${record.id}`, {
      headers: tusHeaders({
        'X-CSRF-Token': csrf,
        'Content-Type': 'application/offset+octet-stream',
        'Upload-Offset': '16',
        'Content-Length': '128',
      }),
      body: streamOf([bytes(128)]),
    })

    expect(res.status).toBe(413)
    expect(await rpcFailure(res)).toEqual({ code: 'PAYLOAD_TOO_LARGE', messageKey: 'uploads.error.overLength' })
    expect(await stagedDataSize(record.id)).toBe(0)
  })
})

describe('tus wire — turn wait', () => {
  it('answers 503 busy after the 30 second wait ran out', async () => {
    vi.useFakeTimers()
    try {
      const { app, csrf } = appFor(adminSession())
      const record = await seedUpload('1', 4096)
      const holder = await holdStagedUploadTurn(record.id)
      clearCapturedLogs()

      const busy = tusFetch(app, 'PATCH', `/rpc/tus/admin/${record.id}`, {
        headers: tusHeaders({
          'Content-Type': 'application/offset+octet-stream',
          'Upload-Offset': '0',
          'X-CSRF-Token': csrf,
        }),
        body: streamOf([bytes(4)]),
      })
      for (let guard = 0; guard < 200 && vi.getTimerCount() < 2; guard += 1) {
        await vi.advanceTimersByTimeAsync(0)
      }
      expect(vi.getTimerCount()).toBeGreaterThanOrEqual(2)
      const settledBeforeTheWait = await Promise.race([
        busy.then(
          () => true as const,
          () => true as const,
        ),
        Promise.resolve().then(() => false as const),
      ])
      expect(settledBeforeTheWait).toBe(false)
      await vi.advanceTimersByTimeAsync(UPLOAD_TURN_WAIT_MS)

      const res = await busy
      expect(res.status).toBe(503)
      expect(await rpcFailure(res)).toEqual({ code: 'SERVICE_UNAVAILABLE', messageKey: 'uploads.error.busy' })

      holder.release()
      await holder.settled
    } finally {
      vi.useRealTimers()
    }
  })

  it('lets a waiter whose request aborted leave the queue and serves the next caller', async () => {
    vi.useFakeTimers()
    try {
      const { app, csrf } = appFor(adminSession())
      const record = await seedUpload('1', 4096)
      const holder = await holdStagedUploadTurn(record.id)
      const controller = new AbortController()

      const aborted = tusFetch(app, 'PATCH', `/rpc/tus/admin/${record.id}`, {
        headers: tusHeaders({
          'Content-Type': 'application/offset+octet-stream',
          'Upload-Offset': '0',
          'X-CSRF-Token': csrf,
        }),
        body: streamOf([bytes(4)]),
        signal: controller.signal,
      })
      for (let guard = 0; guard < 200 && vi.getTimerCount() < 2; guard += 1) {
        await vi.advanceTimersByTimeAsync(0)
      }
      controller.abort(new Error('client went away'))

      const res = await aborted
      expect(res.status).toBe(503)
      expect(await rpcFailure(res)).toEqual({ code: 'SERVICE_UNAVAILABLE', messageKey: 'error.api.timeout' })

      holder.release()
      await holder.settled

      const follower = await tusFetch(app, 'HEAD', `/rpc/tus/admin/${record.id}`, {
        headers: tusHeaders({ 'X-CSRF-Token': csrf }),
      })
      expect(follower.status).toBe(200)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('tus wire — client disconnect', () => {
  it('keeps the acknowledged bytes, answers 503 and logs the disconnect at debug only', async () => {
    vi.useFakeTimers()
    try {
      const { app, csrf } = appFor(adminSession())
      const record = await seedUpload('1', 4096)
      const { stream } = gatedStream(bytes(1024))
      const controller = new AbortController()
      clearCapturedLogs()

      const patch = tusFetch(app, 'PATCH', `/rpc/tus/admin/${record.id}`, {
        headers: tusHeaders({
          'Content-Type': 'application/offset+octet-stream',
          'Upload-Offset': '0',
          'X-CSRF-Token': csrf,
        }),
        body: stream,
        signal: controller.signal,
      })
      for (let guard = 0; guard < 500 && (await stagedDataSize(record.id)) < 1024; guard += 1) {
        await vi.advanceTimersByTimeAsync(1)
      }
      controller.abort(new Error('client went away'))

      const res = await patch
      expect(res.status).toBe(503)
      expect(await rpcFailure(res)).toEqual({ code: 'SERVICE_UNAVAILABLE', messageKey: 'error.api.timeout' })
      expect(await stagedDataSize(record.id)).toBe(1024)

      const capture = capturedLogs()
      expect(
        capture.some(
          (entry) => entry.level === 'debug' && entry.msg === 'Staged upload request ended before its body settled',
        ),
      ).toBe(true)
      expect(capture.some((entry) => entry.level === 'error' || entry.level === 'fatal')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('tus wire — append idle timeout', () => {
  it('answers 503, keeps the bytes and logs the stalled append at debug with the scope and reason', async () => {
    vi.useFakeTimers()
    try {
      const { app, csrf } = appFor(adminSession())
      const record = await seedUpload('1', 4096)
      const { stream } = gatedStream(bytes(1024))
      clearCapturedLogs()

      const patch = tusFetch(app, 'PATCH', `/rpc/tus/admin/${record.id}`, {
        headers: tusHeaders({
          'Content-Type': 'application/offset+octet-stream',
          'Upload-Offset': '0',
          'X-CSRF-Token': csrf,
        }),
        body: stream,
      })
      for (let guard = 0; guard < 500 && (await stagedDataSize(record.id)) < 1024; guard += 1) {
        await vi.advanceTimersByTimeAsync(1)
      }
      await vi.advanceTimersByTimeAsync(60_000)

      const res = await patch
      expect(res.status).toBe(503)
      expect(await rpcFailure(res)).toEqual({ code: 'SERVICE_UNAVAILABLE', messageKey: 'error.api.timeout' })
      expect(await stagedDataSize(record.id)).toBe(1024)

      const logged = capturedLogs().find(
        (entry) => entry.level === 'debug' && entry.msg === 'Staged upload append hit the idle timeout',
      )
      expect(logged?.ctx).toMatchObject({ id: record.id, scope: 'admin', reason: 'idle_timeout' })
      expect(capturedLogs().some((entry) => entry.level === 'error' || entry.level === 'fatal')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('tus wire — wire payloads reach the typed procedures', () => {
  it('streams a real PATCH body to the staged file through the rewritten procedure', async () => {
    const { app, csrf } = appFor(adminSession())
    const payload: AdminUploadCreateInput = {
      kind: 'backup',
      file: { fileName: 'backup.tar.gz', contentType: 'application/octet-stream', byteLength: 6 },
    }
    const record = await createStagedUpload({ scope: 'admin', ownerKey: '1', payload })

    const res = await tusFetch(app, 'PATCH', `/rpc/tus/admin/${record.id}`, {
      headers: tusHeaders({
        'Content-Type': 'application/offset+octet-stream',
        'Upload-Offset': '0',
        'X-CSRF-Token': csrf,
      }),
      body: streamOf([bytes(4), bytes(2)]),
    })

    expect(res.status).toBe(204)
    expect(res.headers.get('upload-offset')).toBe('6')
    expect(await stagedDataSize(record.id)).toBe(6)
    const recordAfter = await readStagedUpload(record.id)
    expect(recordAfter?.completedAt).not.toBeNull()
  })
})
