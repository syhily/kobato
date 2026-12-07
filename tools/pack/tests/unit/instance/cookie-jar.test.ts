import { createCookieJar, createJarFetch } from '@kobato/pack/instance/cookie-jar'
import { afterEach, describe, expect, it, vi } from 'vitest'

function responseWithCookies(cookies: string[], status = 200): Response {
  return new Response(null, { status, headers: cookies.map((cookie) => ['set-cookie', cookie]) })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('instance/cookie-jar — createCookieJar', () => {
  it('parses several Set-Cookie values into one joined header, trimming both pair sides', () => {
    const jar = createCookieJar()
    jar.store(responseWithCookies(['sid=abc; Path=/; HttpOnly', 'theme=dark; SameSite=Lax']))
    jar.store(responseWithCookies(['lang = en-US ; Secure']))
    expect(jar.header()).toBe('sid=abc; theme=dark; lang=en-US')
  })

  it('overwrites a later Set-Cookie by name while keeping the original position', () => {
    const jar = createCookieJar()
    jar.store(responseWithCookies(['sid=one', 'theme=dark']))
    jar.store(responseWithCookies(['sid=two; Path=/']))
    expect(jar.header()).toBe('sid=two; theme=dark')
  })

  it('ignores a Set-Cookie pair without a name or without an = separator', () => {
    const jar = createCookieJar()
    jar.store(responseWithCookies(['nonsense; Path=/', '=valueless', 'ok=yes']))
    expect(jar.header()).toBe('ok=yes')
  })

  it('answers an undefined header while the jar is empty', () => {
    expect(createCookieJar().header()).toBeUndefined()
  })

  it('removes a cookie deleted through Max-Age=0 instead of storing it', () => {
    const jar = createCookieJar()
    jar.store(responseWithCookies(['sid=abc; Path=/']))
    jar.store(responseWithCookies(['sid=gone; Path=/; Max-Age=0', 'kept=1']))
    expect(jar.header()).toBe('kept=1')
    jar.store(responseWithCookies(['kept=1; Max-Age=-1']))
    expect(jar.header()).toBeUndefined()
  })

  it('removes a cookie deleted through a past Expires and keeps one with a future Expires', () => {
    const jar = createCookieJar()
    jar.store(responseWithCookies(['sid=abc; Path=/']))
    jar.store(responseWithCookies([`sid=gone; Expires=${new Date(Date.now() - 60_000).toUTCString()}`]))
    expect(jar.header()).toBeUndefined()
    jar.store(responseWithCookies([`sid=back; Expires=${new Date(Date.now() + 60_000).toUTCString()}`]))
    expect(jar.header()).toBe('sid=back')
  })

  it('keeps a cookie an unparsable Max-Age cannot expire and lets a positive Max-Age win over a past Expires', () => {
    const jar = createCookieJar()
    jar.store(responseWithCookies(['a=1; Max-Age=', 'b=2']))
    expect(jar.header()).toBe('a=1; b=2')
    jar.store(responseWithCookies([`c=3; Max-Age=3600; Expires=${new Date(Date.now() - 60_000).toUTCString()}`]))
    expect(jar.header()).toBe('a=1; b=2; c=3')
  })
})

describe('instance/cookie-jar — createJarFetch send', () => {
  it('joins the jar into the cookie header, stores the response cookies, and forces redirect manual', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(responseWithCookies(['sid=abc; Path=/']))
      .mockResolvedValueOnce(responseWithCookies(['flash=1']))
    const jarFetch = createJarFetch('https://kobato.test')

    const first = await jarFetch.send('/admin', { headers: { accept: 'text/html' } })
    await jarFetch.send('/admin/settings')

    expect(first.status).toBe(200)
    expect(fetchSpy.mock.calls.at(0)?.[0]).toBe('https://kobato.test/admin')
    const firstInit = fetchSpy.mock.calls.at(0)?.[1]
    expect(firstInit?.redirect).toBe('manual')
    expect(new Headers(firstInit?.headers).get('accept')).toBe('text/html')
    expect(new Headers(firstInit?.headers).get('cookie')).toBeNull()

    expect(fetchSpy.mock.calls.at(1)?.[0]).toBe('https://kobato.test/admin/settings')
    const secondInit = fetchSpy.mock.calls.at(1)?.[1]
    expect(secondInit?.redirect).toBe('manual')
    expect(new Headers(secondInit?.headers).get('cookie')).toBe('sid=abc')

    expect(jarFetch.jar.header()).toBe('sid=abc; flash=1')
  })

  it('creates a default 10s timeout signal when init.signal is absent', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout')
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(responseWithCookies([]))
    const jarFetch = createJarFetch('https://kobato.test')

    await jarFetch.send('/admin')

    expect(timeoutSpy).toHaveBeenCalledExactlyOnceWith(10_000)
    expect(fetchSpy.mock.calls.at(0)?.[1]?.signal).toBe(timeoutSpy.mock.results.at(0)?.value)
  })

  it('keeps an explicit init.signal instead of creating a timeout', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout')
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(responseWithCookies([]))
    const controller = new AbortController()
    const jarFetch = createJarFetch('https://kobato.test')

    await jarFetch.send('/admin', { signal: controller.signal })

    expect(timeoutSpy).not.toHaveBeenCalled()
    expect(fetchSpy.mock.calls.at(0)?.[1]?.signal).toBe(controller.signal)
  })

  it('creates no signal at all when timeoutMs is null', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout')
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(responseWithCookies([]))
    const jarFetch = createJarFetch('https://kobato.test', { timeoutMs: null })

    await jarFetch.send('/admin')

    expect(timeoutSpy).not.toHaveBeenCalled()
    expect(fetchSpy.mock.calls.at(0)?.[1]?.signal).toBeUndefined()
  })
})

describe('instance/cookie-jar — createJarFetch postRpc', () => {
  it('posts the { json: input } envelope with the json content type, extra headers, and the rpc path', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(responseWithCookies(['sid=abc']))
    const jarFetch = createJarFetch('https://kobato.test')

    const res = await jarFetch.postRpc('/public/content/bootstrap', { 'x-csrf-token': 'tok' }, { slug: 'hello' })

    expect(res.status).toBe(200)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(fetchSpy.mock.calls.at(0)?.[0]).toBe('https://kobato.test/rpc/public/content/bootstrap')
    const init = fetchSpy.mock.calls.at(0)?.[1]
    expect(init?.method).toBe('POST')
    expect(init?.redirect).toBe('manual')
    expect(init?.body).toBe(JSON.stringify({ json: { slug: 'hello' } }))
    const headers = new Headers(init?.headers)
    expect(headers.get('content-type')).toBe('application/json')
    expect(headers.get('x-csrf-token')).toBe('tok')
    expect(init?.signal).toBeInstanceOf(AbortSignal)
    expect(jarFetch.jar.header()).toBe('sid=abc')
  })

  it('defaults the envelope input to an empty object and sends no extra headers', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(responseWithCookies([]))
    const jarFetch = createJarFetch('https://kobato.test')

    await jarFetch.postRpc('/public/content/bootstrap')

    const init = fetchSpy.mock.calls.at(0)?.[1]
    expect(init?.body).toBe(JSON.stringify({ json: {} }))
    const headers = new Headers(init?.headers)
    expect(headers.get('content-type')).toBe('application/json')
    expect(headers.get('cookie')).toBeNull()
  })
})
