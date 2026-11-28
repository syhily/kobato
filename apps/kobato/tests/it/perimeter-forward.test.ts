import type { ServerType } from '@hono/node-server'
import type { Env } from '@kobato/server/http/hono-env'

import { serve } from '@hono/node-server'
import { createKobatoPerimeter } from '@kobato/perimeter/create-kobato-perimeter'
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

let backend: ServerType
let front: ServerType
let frontUrl: string

beforeAll(async () => {
  const kobato = new Hono<Env>()
  kobato.onError(onErrorHandler)
  kobato.use(requestId())
  kobato.use(requestContextMiddleware)
  kobato.route('/', createApiApp())
  const backendPort = await new Promise<number>((resolve) => {
    backend = serve({ fetch: kobato.fetch, port: 0, hostname: '127.0.0.1', overrideGlobalObjects: false }, (info) =>
      resolve(info.port),
    )
  })

  const perimeter = createKobatoPerimeter({
    kobatoOrigin: `http://127.0.0.1:${backendPort}`,
    kobatoRpcUrl: `http://127.0.0.1:${backendPort}/rpc`,
    requestTimeoutMs: 30_000,
    trustedProxies: [],
    getLogger: () => ({ error: () => undefined }),
  })
  const sayaka = new Hono()
  sayaka.use(perimeter.forwardKobatoFamilies)
  const frontPort = await new Promise<number>((resolve) => {
    front = serve({ fetch: sayaka.fetch, port: 0, hostname: '127.0.0.1', overrideGlobalObjects: false }, (info) =>
      resolve(info.port),
    )
  })
  frontUrl = `http://127.0.0.1:${frontPort}`
})

afterAll(async () => {
  await new Promise<void>((resolve) => front.close(() => resolve()))
  await new Promise<void>((resolve) => backend.close(() => resolve()))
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

describe('sayaka-style forwarder in front of the kobato RPC perimeter', () => {
  it('streams a chunked bodied POST to a body-limited procedure and answers 200', async () => {
    const res = await postChunked(
      frontUrl,
      '/rpc/public/analytics/recordDeviceEnv',
      JSON.stringify({ json: { eventId: '00000000-0000-4000-8000-0000000000bb', hasStatic: true } }),
    )
    expect(res.status).toBe(200)
    expect(JSON.parse(res.body)).toMatchObject({ json: { accepted: true } })
  })
})
