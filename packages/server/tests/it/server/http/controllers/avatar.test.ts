import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { requestResource } from '@kobato/server/tests/utils/resource-http'
import { getTestRuntime } from '@kobato/server/tests/utils/test-runtime'
import { call } from '@orpc/server'
import { Buffer } from 'node:buffer'
import { beforeEach, describe, expect, it } from 'vitest'

const { avatarRouter } = await import('@kobato/server/http/controllers/public/avatar.controller')
const { clearRateLimits } = await import('@kobato/server/infra/rate-limit')

const db = getTestDb()

describe('avatarRouter.find', () => {
  beforeEach(() => {
    clearRateLimits()
    setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  })

  it('returns a hash-based avatar path', async () => {
    const ctx = makePublicCtx({ db })
    const res = await call(avatarRouter.find, { email: 'user@example.com' }, { context: ctx })
    expect(res.avatar).toMatch(/^\/images\/avatar\/[0-9a-f]{64}\.png\?s=120$/)
  })

  it('returns different paths for different emails', async () => {
    const ctx = makePublicCtx({ db })
    const a = await call(avatarRouter.find, { email: 'a@example.com' }, { context: ctx })
    const b = await call(avatarRouter.find, { email: 'b@example.com' }, { context: ctx })
    expect(a.avatar).not.toBe(b.avatar)
  })

  it('returns the same path for the same email', async () => {
    const ctx = makePublicCtx({ db })
    const a = await call(avatarRouter.find, { email: 'same@example.com' }, { context: ctx })
    const b = await call(avatarRouter.find, { email: 'same@example.com' }, { context: ctx })
    expect(a.avatar).toBe(b.avatar)
  })

  it('never returns a numeric user id in the path', async () => {
    const ctx = makePublicCtx({ db })
    const res = await call(avatarRouter.find, { email: 'registered@example.com' }, { context: ctx })
    expect(res.avatar).not.toMatch(/\/\d+\.png$/)
  })
})

describe('plain HTTP GET /images/avatar/:filename', () => {
  beforeEach(() => {
    clearRateLimits()
    setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  })

  const callImage = (hash: string, size?: string, ifNoneMatch?: string, clientAddress?: string) =>
    requestResource(`/images/avatar/${hash}.png${size === undefined ? '' : `?s=${size}`}`, {
      db,
      headers: ifNoneMatch === undefined ? {} : { 'if-none-match': ifNoneMatch },
      ...(clientAddress === undefined ? {} : { clientAddress }),
    })

  it('redirects unknown and empty hashes to the default avatar with 302', async () => {
    const unknown = await callImage('abcdef0123456789')
    expect(unknown.status).toBe(302)
    expect(unknown.headers.get('location')).toBe('/images/default-avatar.png')
    const empty = await callImage('')
    expect(empty.status).toBe(302)
    expect(empty.headers.get('location')).toBe('/images/default-avatar.png')
  })

  it('buckets the per-avatar key on the lowercased hash — five per second', async () => {
    for (let i = 0; i < 5; i += 1) {
      const res = await callImage('ABCDEF0123456789')
      expect(res.status).toBe(302)
    }
    const limited = await callImage('abcdef0123456789')
    expect(limited.status).toBe(429)
    const other = await callImage('fedcba9876543210')
    expect(other.status).toBe(302)
  })

  it('keeps distinct hashes on independent keyed windows behind one IP bucket', async () => {
    for (let i = 0; i < 5; i += 1) {
      await callImage('1111111111111111', undefined, undefined, '203.0.113.9')
    }
    const limited = await callImage('1111111111111111', undefined, undefined, '203.0.113.9')
    expect(limited.status).toBe(429)
    const other = await callImage('2222222222222222', undefined, undefined, '203.0.113.9')
    expect(other.status).toBe(302)
  })

  it('threads the ?s= size query into the domain default bucket', async () => {
    const seenSizes: number[] = []
    const base = getTestRuntime()
    const rt = {
      ...base,
      integrations: {
        ...base.integrations,
        publicResources: {
          serveAvatar: async (input: { size: number }) => {
            seenSizes.push(input.size)
            return { kind: 'redirect' as const }
          },
        },
      },
    }
    const callWithRt = (size?: string) =>
      requestResource(`/images/avatar/abc.png${size === undefined ? '' : `?s=${size}`}`, { db, runtime: rt })
    await callWithRt('256')
    await callWithRt()
    expect(seenSizes).toEqual([256, 128])
  })

  it('answers a rendered PNG with the avatar headers and a strong content etag', async () => {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const base = getTestRuntime()
    const rt = {
      ...base,
      integrations: {
        ...base.integrations,
        publicResources: {
          serveAvatar: async () => ({ kind: 'png' as const, buffer: pngBytes }),
        },
      },
    }
    const res = await requestResource('/images/avatar/abcdef0123456789.png', { db, runtime: rt })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('cache-control')).toBe('public, max-age=604800')
    expect(res.headers.get('content-language')).toBeNull()
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    const etag = res.headers.get('etag') ?? ''
    expect(etag).toMatch(/^"[0-9a-f]{32}"$/)
    expect(Array.from(new Uint8Array(await res.arrayBuffer()))).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ])
  })

  it('answers 304 for a matching If-None-Match and re-serves the PNG otherwise', async () => {
    const base = getTestRuntime()
    const rt = {
      ...base,
      integrations: {
        ...base.integrations,
        publicResources: {
          serveAvatar: async () => ({ kind: 'png' as const, buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]) }),
        },
      },
    }
    const first = await requestResource('/images/avatar/abcdef0123456789.png', { db, runtime: rt })
    const etag = first.headers.get('etag') ?? ''
    const cached = await requestResource('/images/avatar/abcdef0123456789.png', {
      db,
      runtime: rt,
      headers: { 'if-none-match': etag },
    })
    expect(cached.status).toBe(304)
    expect(cached.headers.get('etag')).toBe(etag)
    expect(await cached.text()).toBe('')
    const stale = await requestResource('/images/avatar/abcdef0123456789.png', {
      db,
      runtime: rt,
      headers: { 'if-none-match': '"stale"' },
    })
    expect(stale.status).toBe(200)
  })
})
