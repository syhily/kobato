import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'

// @vitest-environment node
import type { Env } from '@/server/hono-env'
import type { SayakaRequestContext } from '@/server/request-context'

import { cookieRelay } from '@/server/cookie-relay'
import { createSayakaRequestContext } from '@/server/request-context'

function makeContext(responseHeaders: Headers): SayakaRequestContext {
  return createSayakaRequestContext({
    cspNonce: 'nonce',
    client: testFixture<SayakaRequestContext['client']>({}),
    responseHeaders,
    analyticsEventId: 'event-id',
  })
}

function makeApp(responseHeaders: Headers, init: { contentType?: string; status?: number } = {}) {
  const app = new Hono<Env>()
  app.use(async (c, next) => {
    c.set('sayaka', makeContext(responseHeaders))
    await next()
  })
  app.use(cookieRelay)
  app.get('/x', () => {
    return new Response('ok', {
      status: init.status ?? 200,
      headers: init.contentType === undefined ? undefined : { 'Content-Type': init.contentType },
    })
  })
  return app
}

function relayedResponseHeaders(): Headers {
  const responseHeaders = new Headers()
  responseHeaders.append('set-cookie', '__csrf=one; Path=/')
  responseHeaders.append('set-cookie', 'session=two; Path=/')
  return responseHeaders
}

describe('cookieRelay', () => {
  it('appends every Set-Cookie collected from kobato exactly once on an HTML document', async () => {
    const response = await makeApp(relayedResponseHeaders(), { contentType: 'text/html; charset=utf-8' }).request('/x')
    expect(response.headers.getSetCookie()).toEqual(['__csrf=one; Path=/', 'session=two; Path=/'])
  })

  it.each([
    [302, undefined],
    [303, 'text/plain'],
    [200, 'application/json'],
    [404, 'application/json'],
    [500, 'text/plain; charset=utf-8'],
  ])(
    'relays Set-Cookie on non-HTML status %s / content-type %s so session rotation is never dropped',
    async (status, contentType) => {
      const response = await makeApp(relayedResponseHeaders(), { status, contentType }).request('/x')
      expect(response.status).toBe(status)
      expect(response.headers.getSetCookie()).toEqual(['__csrf=one; Path=/', 'session=two; Path=/'])
    },
  )

  it('deduplicates cookies already set on the response and preserves upstream set-cookie headers', async () => {
    const responseHeaders = new Headers()
    responseHeaders.append('set-cookie', 'shared=1; Path=/')
    responseHeaders.append('set-cookie', 'new-cookie=2; Path=/; HttpOnly')
    const app = new Hono<Env>()
    app.use(async (c, next) => {
      c.set('sayaka', makeContext(responseHeaders))
      await next()
    })
    app.use(cookieRelay)
    app.get('/x', (c) => {
      c.header('Set-Cookie', 'shared=1; Path=/', { append: true })
      return c.json({ ok: true })
    })
    const response = await app.request('/x')
    expect(response.headers.getSetCookie()).toEqual(['shared=1; Path=/', 'new-cookie=2; Path=/; HttpOnly'])
  })

  it('adds nothing when kobato set no cookie', async () => {
    const response = await makeApp(new Headers(), { contentType: 'text/html' }).request('/x')
    expect(response.headers.getSetCookie()).toEqual([])
  })

  it('relays nothing when the request never reached the router (proxied paths have no sayaka context)', async () => {
    const app = new Hono<Env>()
    app.use(cookieRelay)
    app.get('/x', (c) => c.text('ok'))
    const response = await app.request('/x')
    expect(response.headers.getSetCookie()).toEqual([])
  })
})
