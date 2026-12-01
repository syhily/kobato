import type { Hono } from 'hono'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { wrapFetchWithLeakedResponseHandler } from '@kobato/server/http/leaked-response'
import { __clearLogCaptureForTests, __logCaptureForTests } from '@kobato/server/infra/logger'
import { beforeEach, describe, expect, it } from 'vitest'

interface FakeApp {
  fetch: (req: Request | string) => Response | Promise<Response>
}

function makeApp(fetchImpl: FakeApp['fetch']): FakeApp {
  return { fetch: fetchImpl }
}

beforeEach(() => {
  __clearLogCaptureForTests()
})

function leakedResponseWarns() {
  return __logCaptureForTests().filter((entry) => entry.msg === 'leaked-response')
}

describe('server/http/leaked-response — wrapFetchWithLeakedResponseHandler', () => {
  it('returns the original response when fetch succeeds', async () => {
    const ok = new Response('hi', { status: 200 })
    const app = makeApp(() => ok)
    wrapFetchWithLeakedResponseHandler(unsafeCast<Hono>(app))
    const res = await app.fetch(new Request('https://example.com'))
    expect(res).toBe(ok)
  })

  it('swallows a leaked Response thrown synchronously and returns it', async () => {
    const leaked = new Response(null, { status: 302, headers: { Location: '/login' } })
    const app = makeApp(() => {
      throw leaked
    })
    wrapFetchWithLeakedResponseHandler(unsafeCast<Hono>(app))
    const res = await app.fetch(new Request('https://example.com'))
    expect(res).toBe(leaked)
  })

  it('swallows a leaked Response rejected from an async fetch', async () => {
    const leaked = new Response(null, { status: 401 })
    const app = makeApp(async () => {
      throw leaked
    })
    wrapFetchWithLeakedResponseHandler(unsafeCast<Hono>(app))
    const res = await app.fetch(new Request('https://example.com'))
    expect(res).toBe(leaked)
  })

  it('logs only the path — the query string can carry one-time tokens (audit P0-9)', async () => {
    const leaked = new Response(null, { status: 302 })
    const app = makeApp(() => {
      throw leaked
    })
    wrapFetchWithLeakedResponseHandler(unsafeCast<Hono>(app))
    await app.fetch(new Request('https://example.com/admin/signin?action=login&token=one-time-secret'))
    const warns = leakedResponseWarns()
    expect(warns).toHaveLength(1)
    expect(warns[0].ctx).toMatchObject({ path: '/admin/signin', status: 302 })
    expect(JSON.stringify(warns)).not.toContain('one-time-secret')
  })

  it('rethrows non-Response sync errors', () => {
    const app = makeApp(() => {
      throw new Error('boom')
    })
    wrapFetchWithLeakedResponseHandler(unsafeCast<Hono>(app))
    expect(() => app.fetch(new Request('https://example.com'))).toThrow('boom')
  })

  it('rethrows non-Response async errors', async () => {
    const app = makeApp(async () => {
      throw new Error('async boom')
    })
    wrapFetchWithLeakedResponseHandler(unsafeCast<Hono>(app))
    await expect(app.fetch(new Request('https://example.com'))).rejects.toThrow('async boom')
  })
})
