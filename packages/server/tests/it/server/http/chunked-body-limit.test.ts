import type { ServerType } from '@hono/node-server'
import type { Env } from '@kobato/server/http/hono-env'

import { serve } from '@hono/node-server'
import { getDatabaseHandle } from '@kobato/server/bootstrap/db-lifecycle'
import { createApiApp } from '@kobato/server/http/app'
import { onErrorHandler } from '@kobato/server/http/errors'
import { requestContextMiddleware } from '@kobato/server/http/middlewares/request-context'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { __resetRateLimitsForTests } from '@kobato/server/infra/rate-limit'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { resetBlogSettingsForTests } from '@kobato/settings/tests/utils/blog-settings'
import { postChunked } from '@kobato/test/post-chunked'
import { Hono } from 'hono'
import { requestId } from 'hono/request-id'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

let server: ServerType
let baseUrl: string

beforeAll(async () => {
  const app = new Hono<Env>()
  app.onError(onErrorHandler)
  app.use(requestId())
  app.use(requestContextMiddleware)
  app.route('/', createApiApp())
  const port = await new Promise<number>((resolve) => {
    server = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1', overrideGlobalObjects: false }, (info) =>
      resolve(info.port),
    )
  })
  baseUrl = `http://127.0.0.1:${port}`
})

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

beforeEach(async () => {
  await clearAllTables(db)
  __resetRateLimitsForTests()
  initAllBatchers(getDatabaseHandle())
  resetBlogSettingsForTests()
})

afterEach(async () => {
  await resetAllBatchers()
})

const BEACON_PATH = '/rpc/public/analytics/recordDeviceEnv'
const VALID_BEACON = JSON.stringify({
  json: { eventId: '00000000-0000-4000-8000-0000000000aa', hasStatic: true },
})
const OVERSIZED_BEACON = JSON.stringify({
  json: { eventId: '00000000-0000-4000-8000-0000000000aa', hasStatic: true, locale: 'x'.repeat(8 * 1024) },
})
const INVALID_BEACON = JSON.stringify({ json: { eventId: 'not-a-uuid', hasStatic: true } })

interface WireAnswer {
  status: number
  body: string
}

async function postWithContentLength(path: string, payload: string): Promise<WireAnswer> {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: payload,
  })
  return { status: res.status, body: await res.text() }
}

describe('RPC body limits over a real @hono/node-server (chunked = no content-length)', () => {
  it('accepts a chunked body under the 4 KiB beacon cap', async () => {
    const res = await postChunked(baseUrl, BEACON_PATH, VALID_BEACON)
    expect(res.status).toBe(200)
    expect(JSON.parse(res.body)).toMatchObject({ json: { accepted: true } })
  })

  it('rejects a chunked body over the cap with the procedure 413 payload', async () => {
    const res = await postChunked(baseUrl, BEACON_PATH, OVERSIZED_BEACON)
    expect(res.status).toBe(413)
    expect(JSON.parse(res.body)).toMatchObject({
      error: { code: 'PAYLOAD_TOO_LARGE', descriptor: { messageKey: 'error.api.payloadTooLarge' } },
    })
  })

  it('answers 400 for a chunked body that fails input validation', async () => {
    const res = await postChunked(baseUrl, BEACON_PATH, INVALID_BEACON)
    expect(res.status).toBe(400)
  })

  it('accepts a content-length body under the cap (fast path unchanged)', async () => {
    const res = await postWithContentLength(BEACON_PATH, VALID_BEACON)
    expect(res.status).toBe(200)
    expect(JSON.parse(res.body)).toMatchObject({ json: { accepted: true } })
  })

  it('rejects a content-length body over the cap with the procedure 413 payload', async () => {
    const res = await postWithContentLength(BEACON_PATH, OVERSIZED_BEACON)
    expect(res.status).toBe(413)
    expect(JSON.parse(res.body)).toMatchObject({
      error: { code: 'PAYLOAD_TOO_LARGE', descriptor: { messageKey: 'error.api.payloadTooLarge' } },
    })
  })

  it('answers 400 for a content-length body that fails input validation', async () => {
    const res = await postWithContentLength(BEACON_PATH, INVALID_BEACON)
    expect(res.status).toBe(400)
  })
})
