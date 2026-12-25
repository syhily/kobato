import type { BlogSession } from '@kobato/server/domains/identity/types'
import type { Env } from '@kobato/server/http/hono-env'
import type { HandlerContext } from '@kobato/server/http/request-context'
import type { Context } from 'hono'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { extractRequestFacts } from '@kobato/server/http/request/request-facts'
import { createLazyAppSnapshot } from '@kobato/server/infra/settings-holder'
import { assertRecord } from '@kobato/server/tests/utils/assert'
import { getTestRuntime } from '@kobato/server/tests/utils/test-runtime'
import { drizzle } from 'drizzle-orm/node-sqlite'
import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'

let capturedContext: unknown
const handlerHandleMock =
  vi.fn<(_req: Request, opts: { context: HandlerContext }) => Promise<{ matched: boolean; response?: Response }>>()

function RPCHandlerMock() {
  return { handle: handlerHandleMock }
}

vi.mock('@orpc/server/fetch', () => ({
  RPCHandler: RPCHandlerMock,
}))

vi.mock('@kobato/server/http/api-router', () => ({
  apiRouter: { mock: true },
}))

vi.mock('@kobato/server/domains/settings/service', () => ({
  hydrateBlogSettings: vi.fn(async () => null),
}))

vi.mock('@kobato/server/http/middlewares/dynamic-body-limit', () => ({
  dynamicBodyLimit: vi.fn(({ onError }: { onError?: (c: Context<Env>) => Response }) => {
    return async (c: Context<Env>, next: () => Promise<void>) => {
      const contentLength = Number(c.req.raw.headers.get('content-length') || '0')
      const maxSize = 10 * 1024 * 1024
      if (contentLength > maxSize) {
        if (onError) {
          return onError(c)
        }
        return c.text('Payload Too Large', 413)
      }
      await next()
    }
  }),
}))

describe('createApiApp', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    handlerHandleMock.mockReset()
  })

  async function makeApp(requestContextOverride?: Env['Variables']['requestContext']) {
    const { createApiApp } = await import('@kobato/server/http/app')
    const app = new Hono<Env>()
    app.use('*', async (c, next) => {
      c.set(
        'requestContext',
        requestContextOverride ??
          testFixture<Env['Variables']['requestContext']>({
            request: c.req.raw,
            responseHeaders: new Headers(),
            session: { id: 'session-1' },
            viewer: null,
            clientAddress: '127.0.0.1',
            requestFacts: extractRequestFacts(c.req.raw),
            db: {},
          }),
      )
      await next()
    })
    app.route('/', createApiApp())
    return app
  }

  async function matchRpc(app: Hono<Env>, onMatch?: (context: HandlerContext) => void): Promise<Response> {
    handlerHandleMock.mockImplementation(async (_req, opts) => {
      capturedContext = opts.context
      onMatch?.(opts.context)
      return {
        matched: true,
        response: new Response('{"ok":true}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      }
    })
    const res = await app.request('/rpc/test', {
      method: 'POST',
      body: '{}',
      headers: { 'content-type': 'application/json' },
    })
    return res
  }

  it('creates a Hono app and returns 404 for unmatched RPC requests', async () => {
    handlerHandleMock.mockResolvedValue({ matched: false })

    const app = await makeApp()
    const res = await app.request('/rpc/unknown', { method: 'POST' })

    expect(res.status).toBe(404)
  })

  it('merges response headers and returns the RPC response on match', async () => {
    const app = await makeApp()
    const res = await matchRpc(app, (context) => {
      context.responseHeaders.append('x-custom', 'yes')
      context.responseHeaders.append('set-cookie', 'a=1')
      context.responseHeaders.append('set-cookie', 'b=2')
    })

    expect(res.status).toBe(200)
    expect(res.headers.get('x-custom')).toBe('yes')
    expect(res.headers.getSetCookie()).toEqual(['a=1', 'b=2'])
    expect(capturedContext).toMatchObject({
      viewer: null,
      clientAddress: '127.0.0.1',
      session: { id: 'session-1' },
    })
    expect(assertRecord(capturedContext).responseHeaders).toBeInstanceOf(Headers)
  })

  it('passes the shared request context instance straight to the oRPC handler', async () => {
    const snapshot = createLazyAppSnapshot()
    const requestContext: HandlerContext = {
      rateLimits: getTestRuntime().rateLimits,
      mail: getTestRuntime().mail,
      request: new Request('http://localhost/rpc/test', { method: 'POST' }),
      responseHeaders: new Headers(),
      session: testFixture<BlogSession>({ id: 'session-1' }),
      viewer: null,
      clientAddress: '127.0.0.1',
      url: new URL('http://localhost/rpc/test'),
      requestFacts: extractRequestFacts(new Request('http://localhost/rpc/test', { method: 'POST' })),
      runtime: getTestRuntime(),
      storage: getTestRuntime().storage,
      db: drizzle.mock(),
      cspNonce: 'test-csp-nonce',
      settings: snapshot().settings,
      localization: snapshot().localization,
    }
    const app = await makeApp(requestContext)
    const res = await matchRpc(app)

    expect(res.status).toBe(200)
    expect(capturedContext).toBe(requestContext)
  })

  it('rejects oversized requests with the custom error body', async () => {
    handlerHandleMock.mockResolvedValue({ matched: false })

    const app = await makeApp()
    const res = await app.request('/rpc/test', {
      method: 'POST',
      body: 'x',
      headers: { 'content-length': String(20 * 1024 * 1024) },
    })

    expect(res.status).toBe(413)
    const body = testFixture<{ error: { message: string } }>(await res.json())
    expect(body.error.message).toBe('请求体过大')
  })
})
