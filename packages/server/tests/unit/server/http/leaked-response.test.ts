import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { Hono } from 'hono'
import { beforeEach, describe, expect, it } from 'vitest'

import { onErrorHandler } from '../../../../src/http/errors'
import { __clearLogCaptureForTests, __logCaptureForTests } from '../../../../src/infra/logger'

interface ErrorBody {
  error: { code: string }
}

function throwValue(error: unknown): never {
  throw error
}

function makeApp(thrower: () => unknown): Hono {
  const app = new Hono()
  app.get('/admin/signin', () => unsafeCast<never>(thrower()))
  app.onError((e, c) => onErrorHandler(e, unsafeCast<never>(c)))
  return app
}

beforeEach(() => {
  __clearLogCaptureForTests()
})

function leakedResponseWarns() {
  return __logCaptureForTests().filter((entry) => entry.msg === 'leaked-response')
}

describe('server/http/leaked-response — a Response thrown through the handler chain', () => {
  it('is returned as is when a handler throws it', async () => {
    const leaked = new Response(null, { status: 302, headers: { Location: '/login' } })
    const res = await makeApp(() => throwValue(leaked)).request('/admin/signin')
    expect(res.status).toBe(302)
    expect(res.headers.get('Location')).toBe('/login')
    expect(leakedResponseWarns()).toHaveLength(1)
  })

  it('is returned as is when an async handler throws it', async () => {
    const leaked = new Response('denied', { status: 401 })
    const res = await makeApp(async () => throwValue(leaked)).request('/admin/signin')
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('denied')
  })

  it('is logged with only the path — the query string can carry one-time tokens (audit P0-9)', async () => {
    const leaked = new Response(null, { status: 302 })
    await makeApp(() => throwValue(leaked)).request(
      'https://example.com/admin/signin?action=login&token=one-time-secret',
    )
    const warns = leakedResponseWarns()
    expect(warns).toHaveLength(1)
    expect(warns[0].ctx).toMatchObject({ path: '/admin/signin', status: 302 })
    expect(JSON.stringify(warns)).not.toContain('one-time-secret')
  })

  it.each([
    ['a string', 'boom'],
    ['a plain object', { code: 'X' }],
    ['null', null],
    [
      'an error that carries the response as its cause',
      new Error('wrapped', { cause: new Response(null, { status: 302 }) }),
    ],
  ])('is not assumed for %s', async (_kind, thrown) => {
    const res = await makeApp(() => throwValue(thrown)).request('/admin/signin')
    expect(res.status).toBe(500)
    expect(unsafeCast<ErrorBody>(await res.json()).error.code).toBe('INTERNAL_SERVER_ERROR')
    expect(leakedResponseWarns()).toHaveLength(0)
  })

  it('is not assumed when the handler answers normally', async () => {
    const res = await makeApp(() => new Response('ok')).request('/admin/signin')
    expect(res.status).toBe(200)
    expect(leakedResponseWarns()).toHaveLength(0)
  })
})
