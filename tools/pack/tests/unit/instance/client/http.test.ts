import { E2eClient } from '@kobato/pack/instance/client/http'
import { afterEach, describe, expect, it, vi } from 'vitest'

function responseWithCookies(cookies: string[], status = 200): Response {
  return new Response(null, { status, headers: cookies.map((cookie) => ['set-cookie', cookie]) })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('instance/client/http — E2eClient', () => {
  it('stores cookies from one response and sends them on the next request', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(responseWithCookies(['sid=abc; Path=/; HttpOnly']))
      .mockResolvedValueOnce(responseWithCookies([]))
    const client = new E2eClient('https://kobato.test')

    const first = await client.get('/admin')
    const second = await client.get('/admin/settings')

    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(fetchSpy.mock.calls.at(0)?.[0]).toBe('https://kobato.test/admin')
    expect(fetchSpy.mock.calls.at(1)?.[0]).toBe('https://kobato.test/admin/settings')
    expect(new Headers(fetchSpy.mock.calls.at(0)?.[1]?.headers).get('cookie')).toBeNull()
    expect(new Headers(fetchSpy.mock.calls.at(1)?.[1]?.headers).get('cookie')).toBe('sid=abc')
  })

  it('reflects the jar through cookieHeader and forces redirect manual', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(responseWithCookies(['sid=abc', 'theme=dark']))
    const client = new E2eClient('https://kobato.test')

    expect(client.cookieHeader()).toBeUndefined()
    await client.get('/admin')
    expect(client.cookieHeader()).toBe('sid=abc; theme=dark')
    expect(fetchSpy.mock.calls.at(0)?.[1]?.redirect).toBe('manual')
  })

  it('posts form fields urlencoded and json bodies with the json content type', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(responseWithCookies([]))
    const client = new E2eClient('https://kobato.test')

    await client.postForm('/account/auth/signin', { email: 'admin@kobato.test', password: 'pw' })
    await client.postJson('/rpc/public/content/bootstrap', { json: {} }, { 'x-csrf-token': 'tok' })

    const formInit = fetchSpy.mock.calls.at(0)?.[1]
    expect(formInit?.method).toBe('POST')
    expect(new Headers(formInit?.headers).get('content-type')).toBe('application/x-www-form-urlencoded')
    expect(formInit?.body).toBe(new URLSearchParams({ email: 'admin@kobato.test', password: 'pw' }).toString())

    const jsonInit = fetchSpy.mock.calls.at(1)?.[1]
    expect(jsonInit?.method).toBe('POST')
    expect(new Headers(jsonInit?.headers).get('content-type')).toBe('application/json')
    expect(new Headers(jsonInit?.headers).get('x-csrf-token')).toBe('tok')
    expect(jsonInit?.body).toBe(JSON.stringify({ json: {} }))
  })

  it('attaches no timeout signal so long-running journeys stay unbounded', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout')
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(responseWithCookies([]))
    const client = new E2eClient('https://kobato.test')

    await client.get('/admin')
    await client.postForm('/account/auth/signin', { email: 'admin@kobato.test', password: 'pw' })
    await client.postJson('/rpc/public/content/bootstrap', {})

    expect(timeoutSpy).not.toHaveBeenCalled()
    for (const call of fetchSpy.mock.calls) {
      expect(call[1]?.signal).toBeUndefined()
    }
  })
})
