import {
  probeRpc,
  extractAssetUrls,
  extractCspNonces,
  stripCsrfTokens,
  strongEtag,
} from '@kobato/pack/instance/split-smoke-probes'
import { afterEach, describe, expect, it, vi } from 'vitest'

function envelopeResponse(output: unknown, cookies: string[] = []): Response {
  return new Response(JSON.stringify({ json: output }), {
    status: 200,
    headers: cookies.map((cookie) => ['set-cookie', cookie]),
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('instance/split-smoke-probes — probeRpc', () => {
  it('defaults the envelope input to an empty object and carries extra headers', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(envelopeResponse({ installState: 'noAdmin' }))

    const probe = await probeRpc('https://kobato.test', '/public/content/archives', {
      'x-forwarded-for': '203.0.113.9',
    })

    expect(probe.status).toBe(200)
    expect(fetchSpy.mock.calls.at(0)?.[0]).toBe('https://kobato.test/rpc/public/content/archives')
    const init = fetchSpy.mock.calls.at(0)?.[1]
    expect(init?.body).toBe(JSON.stringify({ json: {} }))
    expect(init?.method).toBe('POST')
    expect(new Headers(init?.headers).get('x-forwarded-for')).toBe('203.0.113.9')
  })

  it('builds a fresh jar per call so cookies never leak between probes', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(envelopeResponse({}, ['sid=abc; Path=/']))
      .mockResolvedValueOnce(envelopeResponse({}))

    await probeRpc('https://kobato.test', '/public/content/archives')
    await probeRpc('https://kobato.test', '/public/content/archives')

    expect(new Headers(fetchSpy.mock.calls.at(1)?.[1]?.headers).get('cookie')).toBeNull()
  })

  it('applies the suite 10s budget to the probe request', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout')
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(envelopeResponse({}))

    await probeRpc('https://kobato.test', '/public/content/archives')

    expect(timeoutSpy).toHaveBeenCalledExactlyOnceWith(10_000)
  })
})

describe('instance/split-smoke-probes — extractCspNonces', () => {
  const nonceDocument = [
    '<html lang="en"><head>',
    '<script nonce="abc123" src="/assets/entry.client.js"></script>',
    '<script nonce="abc123">console.log(1)</script>',
    '</head><body></body></html>',
  ].join('')

  it('pairs the CSP header nonce with every script-tag nonce', () => {
    const pair = extractCspNonces("default-src 'self'; script-src 'nonce-abc123'", nonceDocument)
    expect(pair.headerNonce).toBe('abc123')
    expect(pair.scriptNonces).toEqual(['abc123', 'abc123'])
  })

  it('answers a null header nonce when the CSP carries none, and no script nonces for a script-free body', () => {
    expect(extractCspNonces("default-src 'self'", nonceDocument)).toEqual({
      headerNonce: null,
      scriptNonces: ['abc123', 'abc123'],
    })
    expect(extractCspNonces(null, '<p>no scripts here</p>')).toEqual({ headerNonce: null, scriptNonces: [] })
  })

  it('extracts divergent script nonces so the phase assertions can catch the mismatch', () => {
    const pair = extractCspNonces(
      "script-src 'nonce-one'",
      '<script nonce="one"></script><script nonce="two"></script>',
    )
    expect(pair.scriptNonces).toEqual(['one', 'two'])
    expect(pair.scriptNonces.every((nonce) => nonce === pair.headerNonce)).toBe(false)
  })
})

describe('instance/split-smoke-probes — extractAssetUrls', () => {
  it('extracts the unique src/href URLs captured by the pattern', () => {
    const body = '<link href="/assets/one.js"><script src="/assets/two.js"></script><a href="/posts/x">y</a>'
    expect(extractAssetUrls(body, /(?:src|href)="(\/assets\/[^"]+)"/g)).toEqual(['/assets/one.js', '/assets/two.js'])
  })

  it('de-duplicates repeated URLs and answers them in first-seen order', () => {
    const body = '<script src="/a.js"></script><script src="/b.js"></script><script src="/a.js"></script>'
    expect(extractAssetUrls(body, /(?:src|href)="(\/[^"]+\.js)"/g)).toEqual(['/a.js', '/b.js'])
  })

  it('answers an empty list when the document references nothing matching', () => {
    expect(extractAssetUrls('<p>no assets</p>', /(?:src|href)="(\/assets\/[^"]+)"/g)).toEqual([])
  })
})

describe('instance/split-smoke-probes — stripCsrfTokens', () => {
  it('drops csrfToken keys recursively and leaves the rest untouched', () => {
    expect(
      stripCsrfTokens({ json: { csrfToken: 'tok', installState: 'noAdmin' }, meta: [{ csrfToken: 'x', a: 1 }] }),
    ).toEqual({ json: { installState: 'noAdmin' }, meta: [{ a: 1 }] })
    expect(stripCsrfTokens('plain')).toBe('plain')
  })
})

describe('instance/split-smoke-probes — strongEtag', () => {
  it('strips the weak marker and keeps strong tags as-is', () => {
    expect(strongEtag('W/"abc"')).toBe('"abc"')
    expect(strongEtag('"abc"')).toBe('"abc"')
  })
})
