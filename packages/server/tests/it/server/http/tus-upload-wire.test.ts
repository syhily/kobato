import type { ServerType } from '@hono/node-server'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { tusResponseMiddleware } from '@kobato/server/http/middlewares/tus-response'
import { capturedLogs, clearCapturedLogs } from '@kobato/server/infra/logger'
import { clearRateLimits } from '@kobato/server/infra/rate-limit'
import { resetTaskQueues } from '@kobato/server/infra/task-queue-registry'
import { readStagedUpload } from '@kobato/server/infra/uploads/staged-uploads'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import {
  adminUploadPayload,
  armStagedUploadsForTests,
  disarmStagedUploadsForTests,
  MIB,
  stagedDataSize,
} from '@kobato/server/tests/utils/staged-uploads'
import {
  createUploadTicket,
  pollUntil,
  seedAdminSession,
  startTusListener,
  type TusListener,
} from '@kobato/server/tests/utils/tus-harness'
import http from 'node:http'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

const TUS = { 'Tus-Resumable': '1.0.0' }
const OCTET_STREAM = 'application/offset+octet-stream'

let listener: TusListener
let server: ServerType
let baseUrl: string
let uploadsRoot: string

beforeAll(async () => {
  listener = await startTusListener((app) => app.use(tusResponseMiddleware()))
  server = listener.server
  baseUrl = listener.baseUrl
})

afterAll(async () => {
  await listener.close()
})

beforeEach(async () => {
  await clearAllTables(db)
  clearRateLimits()
  resetTaskQueues()
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  uploadsRoot = await armStagedUploadsForTests({ fakeTimers: false })
})

afterEach(async () => {
  resetTaskQueues()
  await disarmStagedUploadsForTests(uploadsRoot)
})

interface WireAnswer {
  status: number
  body: string
  headers: Record<string, string | string[] | undefined>
}

function wireHeaders(res: http.IncomingMessage): Record<string, string | string[] | undefined> {
  return testFixture<Record<string, string | string[] | undefined>>(res.headers)
}

function tusAuth(): Promise<Record<string, string>> {
  return seedAdminSession(db, 'tus-wire-csrf-token').then(({ cookie, csrf }) => ({ cookie, 'x-csrf-token': csrf }))
}

async function createUpload(auth: Record<string, string>, byteLength: number): Promise<{ id: string; path: string }> {
  const ticket = await createUploadTicket(baseUrl, auth, adminUploadPayload(byteLength))
  return { id: ticket.id, path: ticket.uploadUrl }
}

function wireAnswerOf(res: http.IncomingMessage, chunks: Buffer[]): WireAnswer {
  return {
    status: res.statusCode ?? 0,
    body: Buffer.concat(chunks).toString('utf8'),
    headers: wireHeaders(res),
  }
}

function requestWithContentLength(
  path: string,
  method: 'PATCH' | 'POST',
  headers: Record<string, string>,
  contentLength: number,
  body: Buffer | null,
): Promise<WireAnswer> {
  return new Promise((resolve) => {
    const req = http.request(`${baseUrl}${path}`, {
      method,
      headers: { ...headers, 'content-length': String(contentLength) },
      agent: false,
    })
    const chunks: Buffer[] = []
    let finished = false
    const finish = (answer: WireAnswer): void => {
      if (!finished) {
        finished = true
        resolve(answer)
      }
    }
    req.on('response', (res) => {
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => finish(wireAnswerOf(res, chunks)))
      res.on('close', () => finish(wireAnswerOf(res, chunks)))
    })
    req.on('error', () => {
      finish({ status: 0, body: '', headers: {} })
    })
    if (body !== null) {
      req.write(body)
    }
    req.end()
  })
}

async function patchChunked(
  path: string,
  headers: Record<string, string>,
  chunks: Buffer[],
  afterLast?: () => Promise<'end' | 'destroy'>,
): Promise<WireAnswer> {
  return new Promise((resolve) => {
    const req = http.request(`${baseUrl}${path}`, { method: 'PATCH', headers, agent: false })
    const responseChunks: Buffer[] = []
    const pending = { resolve: null as (() => void) | null }
    let finished = false
    const finish = (answer: WireAnswer): void => {
      if (!finished) {
        finished = true
        resolve(answer)
      }
    }
    let currentRes: http.IncomingMessage | null = null
    req.on('response', (res) => {
      currentRes = res
      res.on('data', (chunk: Buffer) => responseChunks.push(chunk))
      res.on('end', () => finish(wireAnswerOf(res, responseChunks)))
      res.on('close', () => finish(wireAnswerOf(res, responseChunks)))
      res.on('error', () => finish(wireAnswerOf(res, responseChunks)))
    })
    req.on('error', () => {
      pending.resolve?.()
      if (currentRes !== null) {
        finish(wireAnswerOf(currentRes, responseChunks))
      } else {
        setTimeout(() => finish({ status: 0, body: '', headers: {} }), 150)
      }
    })
    void (async () => {
      for (const chunk of chunks) {
        for (let offset = 0; offset < chunk.length; offset += 64 * 1024) {
          if (finished || req.destroyed) {
            break
          }
          const slice = chunk.subarray(offset, offset + 64 * 1024)
          await new Promise<void>((resolveCurrentWrite) => {
            pending.resolve = resolveCurrentWrite
            req.write(slice, () => resolveCurrentWrite())
          })
          pending.resolve = null
        }
        if (finished || req.destroyed) {
          return
        }
      }
      if (afterLast !== undefined && (await afterLast()) === 'destroy') {
        req.destroy()
        return
      }
      req.end()
    })()
  })
}

function patchAwaitingHeaders(
  path: string,
  headers: Record<string, string>,
  contentLength: number,
  body: Buffer,
): Promise<{
  status: number
  headers: Record<string, string | string[] | undefined>
  drain: Promise<WireAnswer>
}> {
  return new Promise((resolveHeaders) => {
    const req = http.request(`${baseUrl}${path}`, {
      method: 'PATCH',
      headers: { ...headers, 'content-length': String(contentLength) },
      agent: false,
    })
    const chunks: Buffer[] = []
    const pending = { resolve: null as (() => void) | null }
    let finished = false
    const drain = new Promise<WireAnswer>((resolveDrain) => {
      req.on('response', (res) => {
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => {
          if (!finished) {
            finished = true
            resolveDrain(wireAnswerOf(res, chunks))
          }
        })
        res.on('close', () => {
          if (!finished) {
            finished = true
            resolveDrain(wireAnswerOf(res, chunks))
          }
        })
        resolveHeaders({ status: res.statusCode ?? 0, headers: wireHeaders(res), drain })
      })
      req.on('error', () => {
        pending.resolve?.()
        if (!finished) {
          finished = true
          resolveDrain({ status: 0, body: '', headers: {} })
        }
      })
    })
    void (async () => {
      const slice = 64 * 1024
      for (let offset = 0; offset < body.length; offset += slice) {
        if (req.destroyed) {
          return
        }
        await new Promise<void>((resolveCurrentWrite) => {
          pending.resolve = resolveCurrentWrite
          req.write(body.subarray(offset, offset + slice), () => resolveCurrentWrite())
        })
        pending.resolve = null
      }
      req.end()
    })()
  })
}

function connectionsOf(target: ServerType): Promise<number> {
  return new Promise((resolve, reject) => {
    target.getConnections((error, count) => {
      if (error !== null) {
        reject(error)
        return
      }
      resolve(count)
    })
  })
}

function bundleWithLimit(maxRequestBodySize: number): BlogSettingsBundle {
  return testFixture<BlogSettingsBundle>({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    limits: { ...TEST_BLOG_SETTINGS_BUNDLE.limits, maxRequestBodySize },
  })
}

async function headOffset(path: string, auth: Record<string, string>): Promise<string> {
  const res = await fetch(`${baseUrl}${path}`, { method: 'HEAD', headers: { ...TUS, ...auth } })
  expect(res.status).toBe(200)
  const offset = res.headers.get('upload-offset')
  expect(offset).not.toBeNull()
  return offset ?? ''
}

describe('tus wire — chunk and body-limit matrix over a real listener', () => {
  it.each([
    { label: '1 KiB', limit: 1024, below: 512, fileBytes: 3 * 1024, chunk: 1024, chunk2: 1024 },
    { label: '1 MiB - 1', limit: MIB - 1, below: 64 * 1024, fileBytes: 2 * (MIB - 1), chunk: MIB - 1, chunk2: MIB - 1 },
    { label: '1 MiB', limit: MIB, below: 64 * 1024, fileBytes: 2 * MIB + 1024, chunk: MIB, chunk2: MIB },
    {
      label: '100 MiB',
      limit: 100 * MIB,
      below: 64 * 1024,
      fileBytes: 100 * MIB + 2 * 1024,
      chunk: 50 * MIB,
      chunk2: 50 * MIB + 2 * 1024,
    },
  ] as const)(
    'uploads files below and above the $label body limit and rejects an over-limit PATCH',
    { timeout: 180_000 },
    async ({ limit, below, fileBytes, chunk, chunk2 }) => {
      setBlogSettingsBundleForTests(bundleWithLimit(limit))
      const auth = await tusAuth()
      const { id, path } = await createUpload(auth, fileBytes)

      const head = await fetch(`${baseUrl}${path}`, { method: 'HEAD', headers: { ...TUS, ...auth } })
      expect(head.status).toBe(200)
      expect(head.headers.get('x-kobato-upload-chunk-size')).toBe(String(Math.min(limit, 32 * MIB)))
      expect(head.headers.get('upload-length')).toBe(String(fileBytes))

      const withLength = await requestWithContentLength(
        path,
        'PATCH',
        { ...TUS, ...auth, 'content-type': OCTET_STREAM, 'upload-offset': '0' },
        chunk,
        Buffer.alloc(chunk),
      )
      expect(withLength.status).toBe(204)
      expect(withLength.headers['upload-offset']).toBe(String(chunk))

      const chunked = await patchChunked(
        path,
        { ...TUS, ...auth, 'content-type': OCTET_STREAM, 'upload-offset': String(chunk) },
        [Buffer.alloc(chunk2)],
      )
      expect(chunked.status).toBe(204)
      expect(chunked.headers['upload-offset']).toBe(String(chunk + chunk2))

      const remaining = fileBytes - chunk - chunk2
      if (chunk + 1 <= 2 * MIB) {
        const overChunked = await patchChunked(
          path,
          { ...TUS, ...auth, 'content-type': OCTET_STREAM, 'upload-offset': String(chunk + chunk2) },
          [Buffer.alloc(chunk + 1)],
        )
        expect(overChunked.status).toBe(413)
        expect(overChunked.headers['tus-resumable']).toBe('1.0.0')
        const overChunkedBody = testFixture<{
          json: { code: string; data: { descriptor: { messageKey: string } } }
        }>(JSON.parse(overChunked.body))
        expect(overChunkedBody.json.code).toBe('PAYLOAD_TOO_LARGE')
        expect(overChunkedBody.json.data.descriptor.messageKey).toBe(
          remaining + 1 <= limit ? 'uploads.error.overLength' : 'error.api.payloadTooLarge',
        )
      } else {
        const overLength = await requestWithContentLength(
          path,
          'PATCH',
          { ...TUS, ...auth, 'content-type': OCTET_STREAM, 'upload-offset': String(chunk + chunk2) },
          remaining + 1,
          Buffer.alloc(remaining + 1),
        )
        expect(overLength.status).toBe(413)
        expect(overLength.headers['tus-resumable']).toBe('1.0.0')
        const overLengthBody = testFixture<{
          json: { code: string; data: { descriptor: { messageKey: string } } }
        }>(JSON.parse(overLength.body))
        expect(overLengthBody.json.code).toBe('PAYLOAD_TOO_LARGE')
        expect(overLengthBody.json.data.descriptor.messageKey).toBe('uploads.error.overLength')
      }

      const acknowledged = Number(await headOffset(path, auth))
      const remainder = fileBytes - acknowledged
      if (remainder > 0) {
        const final = await requestWithContentLength(
          path,
          'PATCH',
          { ...TUS, ...auth, 'content-type': OCTET_STREAM, 'upload-offset': String(acknowledged) },
          remainder,
          Buffer.alloc(remainder),
        )
        expect(final.status).toBe(204)
      }

      expect(await headOffset(path, auth)).toBe(String(fileBytes))
      const staged = await readStagedUpload(id)
      expect(staged?.size).toBe(fileBytes)

      const belowUpload = await createUpload(auth, below)
      const belowPatch = await requestWithContentLength(
        belowUpload.path,
        'PATCH',
        { ...TUS, ...auth, 'content-type': OCTET_STREAM, 'upload-offset': '0' },
        below,
        Buffer.alloc(below),
      )
      expect(belowPatch.status).toBe(204)
      expect(belowPatch.headers['upload-offset']).toBe(String(below))
      expect(await headOffset(belowUpload.path, auth)).toBe(String(below))
      const belowStaged = await readStagedUpload(belowUpload.id)
      expect(belowStaged?.size).toBe(below)
    },
  )
})

describe('tus wire — early rejection over a real socket', () => {
  it.each([
    { bodyBytes: 1, contentLength: 17 },
    { bodyBytes: 8 * MIB, contentLength: 8 * MIB },
  ])(
    'refuses a Content-Length past the declared length before reading a $bodyBytes-byte body',
    { timeout: 60_000 },
    async ({ bodyBytes, contentLength }) => {
      const auth = await tusAuth()
      const { path } = await createUpload(auth, 16)
      const baseline = await connectionsOf(server)

      const early = await patchAwaitingHeaders(
        path,
        { ...TUS, ...auth, 'content-type': OCTET_STREAM, 'upload-offset': '0' },
        contentLength,
        Buffer.alloc(bodyBytes),
      )

      expect(early.status).toBe(413)
      expect(early.headers['tus-resumable']).toBe('1.0.0')

      const drained = await early.drain
      expect(drained.status).toBe(413)
      expect(JSON.parse(drained.body)).toMatchObject({
        json: { code: 'PAYLOAD_TOO_LARGE', data: { descriptor: { messageKey: 'uploads.error.overLength' } } },
      })

      await expect.poll(() => connectionsOf(server), { timeout: 2_000, interval: 50 }).toBe(baseline)
      expect(await headOffset(path, auth)).toBe('0')
    },
  )
})

describe('tus wire — over-length transfer', () => {
  it('refuses a chunked PATCH that crosses the declared length mid-stream and keeps the bytes below the length', async () => {
    const auth = await tusAuth()
    const { path } = await createUpload(auth, 10)

    const answer = await patchChunked(path, { ...TUS, ...auth, 'content-type': OCTET_STREAM, 'upload-offset': '0' }, [
      Buffer.alloc(6),
      Buffer.alloc(10),
    ])

    expect(answer.status).toBe(413)
    expect(answer.headers['tus-resumable']).toBe('1.0.0')
    expect(JSON.parse(answer.body)).toMatchObject({
      json: { code: 'PAYLOAD_TOO_LARGE', data: { descriptor: { messageKey: 'uploads.error.overLength' } } },
    })
    expect(await headOffset(path, auth)).toBe('10')
  })
})

describe('tus wire — client disconnect over a real socket', () => {
  it('keeps the acknowledged bytes and logs the disconnect at debug without an error-level log', async () => {
    const auth = await tusAuth()
    const { id, path } = await createUpload(auth, 4096)
    clearCapturedLogs()

    await patchChunked(
      path,
      { ...TUS, ...auth, 'content-type': OCTET_STREAM, 'upload-offset': '0' },
      [Buffer.alloc(2 * 1024)],
      async () => {
        await pollUntil(async () => (await stagedDataSize(id)) >= 2 * 1024, { timeoutMs: 5_000, intervalMs: 10 })
        return 'destroy' as const
      },
    )

    await pollUntil(
      () =>
        capturedLogs().some(
          (entry) => entry.level === 'debug' && entry.msg === 'Staged upload request ended before its body settled',
        ),
      { timeoutMs: 5_000, intervalMs: 10 },
    )
    expect(await headOffset(path, auth)).toBe('2048')

    const capture = capturedLogs()
    expect(capture.some((entry) => entry.level === 'error' || entry.level === 'fatal')).toBe(false)
  })
})
