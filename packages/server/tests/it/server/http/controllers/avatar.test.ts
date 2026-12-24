import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { call } from '@orpc/server'
import { Buffer } from 'node:buffer'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { avatarRouter } = await import('@kobato/server/http/controllers/public/avatar.controller')
const { __resetRateLimitsForTests } = await import('@kobato/server/infra/rate-limit')

const db = getTestDb()

describe('avatarRouter.find', () => {
  beforeEach(() => {
    __resetRateLimitsForTests()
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

describe('avatarRouter.image', () => {
  beforeEach(() => {
    __resetRateLimitsForTests()
    setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  })

  const callImage = (input: { hash: string; size?: string; ifNoneMatch?: string }, clientAddress?: string) =>
    call(avatarRouter.image, input, {
      context: makePublicCtx({ db, ...(clientAddress === undefined ? {} : { clientAddress }) }),
    })

  it('answers the default-avatar redirect envelope for an unknown hash', async () => {
    const answer = await callImage({ hash: 'abcdef0123456789' })
    expect(answer).toEqual({
      kind: 'redirect',
      location: '/images/default-avatar.png',
      cacheControl: null,
    })
  })

  it('redirects an empty hash without touching the avatar chain', async () => {
    const answer = await callImage({ hash: '' })
    expect(answer).toMatchObject({ kind: 'redirect' })
  })

  it('buckets the per-avatar key on the lowercased hash — five per second', async () => {
    for (let i = 0; i < 5; i += 1) {
      const awaited1 = await callImage({ hash: 'ABCDEF0123456789' })
      expect(awaited1.kind).toBe('redirect')
    }
    await expect(callImage({ hash: 'abcdef0123456789' })).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' })
    const awaited2 = await callImage({ hash: 'fedcba9876543210' })
    expect(awaited2.kind).toBe('redirect')
  })

  it('keeps distinct hashes on independent keyed windows behind one IP bucket', async () => {
    for (let i = 0; i < 5; i += 1) {
      const awaited3 = await callImage({ hash: '1111111111111111' }, '203.0.113.9')
      expect(awaited3.kind).toBe('redirect')
    }
    await expect(callImage({ hash: '1111111111111111' }, '203.0.113.9')).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
    })
    const awaited4 = await callImage({ hash: '2222222222222222' }, '203.0.113.9')
    expect(awaited4.kind).toBe('redirect')
  })

  it('threads the ?s= size query into the domain default bucket', async () => {
    const sizeSpy = await import('@kobato/server/domains/engagement/comments/avatar')
    const serve = vi.spyOn(sizeSpy, 'serveAvatar')
    serve.mockResolvedValue({ kind: 'redirect' })
    try {
      await callImage({ hash: 'abc', size: '256' })
      expect(serve).toHaveBeenCalledWith(expect.anything(), 'abc', 256)
      serve.mockClear()
      await callImage({ hash: 'abc' })
      expect(serve).toHaveBeenCalledWith(expect.anything(), 'abc', 128)
    } finally {
      serve.mockRestore()
    }
  })

  it('answers a rendered PNG with the avatar profile and a strong content etag', async () => {
    const sizeSpy = await import('@kobato/server/domains/engagement/comments/avatar')
    const serve = vi.spyOn(sizeSpy, 'serveAvatar')
    serve.mockResolvedValue({ kind: 'png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) })
    try {
      const answer = await callImage({ hash: 'abcdef0123456789' })
      expect(answer).toMatchObject({
        kind: 'ok',
        contentType: 'image/png',
        cacheControl: 'public, max-age=604800',
        contentLanguage: null,
      })
      if (answer.kind !== 'ok') {
        throw new Error('expected an ok answer')
      }
      expect(answer.etag).toMatch(/^"[0-9a-f]{32}"$/)
      const bytes = new Uint8Array(await answer.body.arrayBuffer())
      expect(Array.from(bytes)).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    } finally {
      serve.mockRestore()
    }
  })

  it('answers not-modified for a matching If-None-Match and re-serves the PNG otherwise', async () => {
    const sizeSpy = await import('@kobato/server/domains/engagement/comments/avatar')
    const serve = vi.spyOn(sizeSpy, 'serveAvatar')
    serve.mockResolvedValue({ kind: 'png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]) })
    try {
      const first = await callImage({ hash: 'abcdef0123456789' })
      if (first.kind !== 'ok') {
        throw new Error('expected an ok answer')
      }
      const cached = await callImage({ hash: 'abcdef0123456789', ifNoneMatch: first.etag })
      expect(cached).toEqual({
        kind: 'not-modified',
        etag: first.etag,
        contentType: 'image/png',
        cacheControl: 'public, max-age=604800',
        contentLanguage: null,
      })
      const stale = await callImage({ hash: 'abcdef0123456789', ifNoneMatch: '"stale"' })
      expect(stale.kind).toBe('ok')
    } finally {
      serve.mockRestore()
    }
  })
})
