import { createCookieJar } from '@kobato/pack/instance/cookie-jar'
import { describe, expect, it } from 'vitest'

function responseWithCookies(cookies: string[], status = 200): Response {
  return new Response(null, { status, headers: cookies.map((cookie) => ['set-cookie', cookie]) })
}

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
