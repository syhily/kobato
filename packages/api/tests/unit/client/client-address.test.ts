import { describe, expect, it } from 'vitest'

import { getClientAddress } from '../../../src/client/client-address'

function buildRequest(headers: Record<string, string> = {}): Request {
  return new Request('https://example.com', { headers })
}

describe('api/client/client-address — getClientAddress', () => {
  it('returns the direct ip when no proxy header is set', () => {
    expect(getClientAddress(buildRequest(), '203.0.113.1')).toBe('203.0.113.1')
  })

  it('returns the direct ip verbatim for remote connections even with proxy headers', () => {
    const req = buildRequest({ 'x-forwarded-for': '198.51.100.1' })
    expect(getClientAddress(req, '203.0.113.1')).toBe('203.0.113.1')
  })

  it('returns a safe placeholder when the direct peer is unavailable', () => {
    expect(getClientAddress(buildRequest())).toBe('unknown')
  })

  it('passes a port-keyed direct peer through verbatim, ignoring proxy headers', () => {
    const req = buildRequest({ 'x-forwarded-for': '198.51.100.1' })
    expect(getClientAddress(req, 'port:43210')).toBe('port:43210')
  })

  it('does NOT trust cf-connecting-ip when the direct peer is unavailable', () => {
    const req = buildRequest({ 'cf-connecting-ip': '198.51.100.5' })
    expect(getClientAddress(req, undefined)).toBe('unknown')
  })

  it('does NOT trust x-real-ip when the direct peer is unavailable', () => {
    const req = buildRequest({ 'x-real-ip': '198.51.100.7' })
    expect(getClientAddress(req, undefined)).toBe('unknown')
  })

  it('does NOT trust x-forwarded-for when the direct peer is unavailable', () => {
    const req = buildRequest({ 'x-forwarded-for': '203.0.113.1, 198.51.100.10' })
    expect(getClientAddress(req, undefined)).toBe('unknown')
  })

  it('trusts cf-connecting-ip when direct connection is loopback', () => {
    const req = buildRequest({ 'cf-connecting-ip': '198.51.100.5' })
    expect(getClientAddress(req, '127.0.0.1')).toBe('198.51.100.5')
  })

  it('falls through cf-connecting-ip when the value is not a valid ip', () => {
    const req = buildRequest({
      'cf-connecting-ip': 'not-an-ip',
      'x-real-ip': '198.51.100.6',
    })
    expect(getClientAddress(req, '127.0.0.1')).toBe('198.51.100.6')
  })

  it('trusts x-real-ip when direct connection is loopback', () => {
    const req = buildRequest({ 'x-real-ip': '198.51.100.7' })
    expect(getClientAddress(req, '::1')).toBe('198.51.100.7')
  })

  it('uses the rightmost x-forwarded-for entry when loopback', () => {
    const req = buildRequest({ 'x-forwarded-for': '203.0.113.1, 198.51.100.10' })
    expect(getClientAddress(req, '127.0.0.1')).toBe('198.51.100.10')
  })

  it('skips malformed x-forwarded-for hops', () => {
    const req = buildRequest({ 'x-forwarded-for': 'garbage, 198.51.100.20' })
    expect(getClientAddress(req, '127.0.0.1')).toBe('198.51.100.20')
  })

  it('returns loopback when proxy headers are present but all malformed', () => {
    const req = buildRequest({ 'x-forwarded-for': 'not-an-ip' })
    expect(getClientAddress(req, '127.0.0.1')).toBe('127.0.0.1')
  })

  it('recognises ::ffff:127.0.0.1 as loopback', () => {
    const req = buildRequest({ 'x-real-ip': '198.51.100.30' })
    expect(getClientAddress(req, '::ffff:127.0.0.1')).toBe('198.51.100.30')
  })

  it('recognises other 127.x.x.x addresses as loopback', () => {
    const req = buildRequest({ 'x-real-ip': '198.51.100.40' })
    expect(getClientAddress(req, '127.1.2.3')).toBe('198.51.100.40')
  })

  it('trusts proxy headers when the direct peer matches a trusted proxy CIDR', () => {
    const req = buildRequest({ 'x-forwarded-for': '198.51.100.50' })
    expect(getClientAddress(req, '172.18.0.2', ['172.18.0.0/16'])).toBe('198.51.100.50')
  })

  it('trusts proxy headers when the direct peer exactly matches a trusted proxy entry', () => {
    const req = buildRequest({ 'x-real-ip': '198.51.100.51' })
    expect(getClientAddress(req, 'fd00::5', ['fd00::5'])).toBe('198.51.100.51')
  })

  it('ignores forged proxy headers from a peer outside the trusted list', () => {
    const req = buildRequest({ 'x-forwarded-for': '198.51.100.52' })
    expect(getClientAddress(req, '172.19.0.2', ['172.18.0.0/16'])).toBe('172.19.0.2')
  })

  it('keeps loopback trusted with an empty trusted proxy list (the default)', () => {
    const req = buildRequest({ 'x-real-ip': '198.51.100.53' })
    expect(getClientAddress(req, '127.0.0.1', [])).toBe('198.51.100.53')
  })
})

describe('api/client/client-address — getDirectRemoteAddress & isLoopbackAddress', () => {
  it('reads socket remoteAddress from Node-style and Hono-node-server env shapes', async () => {
    const { getDirectRemoteAddress } = await import('../../../src/client/client-address')
    expect(getDirectRemoteAddress({ env: { incoming: { socket: { remoteAddress: '10.0.0.2' } } } })).toBe('10.0.0.2')
    expect(getDirectRemoteAddress({ env: { server: { incoming: { socket: { remoteAddress: '10.0.0.3' } } } } })).toBe(
      '10.0.0.3',
    )
    expect(getDirectRemoteAddress({ env: { incoming: { socket: { remotePort: 43210 } } } })).toBe('port:43210')
    expect(getDirectRemoteAddress({ env: null })).toBeUndefined()
    expect(getDirectRemoteAddress({ env: 'string' })).toBeUndefined()
    expect(getDirectRemoteAddress({})).toBeUndefined()
  })

  it('identifies loopback addresses including mapped IPv6 loopbacks', async () => {
    const { isLoopbackAddress } = await import('../../../src/client/client-address')
    expect(isLoopbackAddress('127.0.0.1')).toBe(true)
    expect(isLoopbackAddress('127.8.9.10')).toBe(true)
    expect(isLoopbackAddress('::1')).toBe(true)
    expect(isLoopbackAddress('::ffff:127.0.0.1')).toBe(true)
    expect(isLoopbackAddress('203.0.113.1')).toBe(false)
  })
})

describe('api/client/client-address — visitorAddress', () => {
  it('returns undefined when the direct peer is unknown', async () => {
    const { visitorAddress } = await import('../../../src/client/client-address')
    expect(visitorAddress(new Request('http://sayaka.local/'), undefined, [])).toBeUndefined()
  })

  it('trusts forwarding headers from loopback and configured proxies only', async () => {
    const { visitorAddress } = await import('../../../src/client/client-address')
    const req = new Request('http://sayaka.local/', {
      headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.5' },
    })
    expect(visitorAddress(req, '127.0.0.1', [])).toBe('10.0.0.5')
    expect(visitorAddress(req, '192.0.2.10', [])).toBe('192.0.2.10')
    expect(visitorAddress(req, '172.18.0.2', ['172.18.0.0/16'])).toBe('10.0.0.5')
  })
})
