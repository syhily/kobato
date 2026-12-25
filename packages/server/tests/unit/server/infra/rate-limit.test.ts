import { rateLimitDefaults } from '@kobato/api/floor/settings/rate-limit-defaults'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { clearCapturedLogs, capturedLogs } from '@kobato/server/infra/logger'
import {
  RateLimiterRegistry,
  rateLimitKey,
  rateLimitIpKey,
  type RateLimitResult,
} from '@kobato/server/infra/rate-limit'
import { createSettingsStore } from '@kobato/server/infra/settings-holder'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const testSettingsStore = createSettingsStore(TEST_BLOG_SETTINGS_BUNDLE)
const registry = new RateLimiterRegistry(() => testSettingsStore.bundle())

const sampleBucket = { windowSeconds: 60, maxAttempts: 3 }
const T0 = new Date('2026-01-01T00:00:00.000Z').getTime()

describe('rate-limit', () => {
  beforeEach(() => {
    clearCapturedLogs()
    vi.useFakeTimers()
    vi.setSystemTime(T0)
    vi.clearAllMocks()
    registry.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('readBucket prefers live settings and falls back to defaults', () => {
    testSettingsStore.write({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: { ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!, signIn: sampleBucket },
    })
    expect(registry.readBucket('signIn')).toEqual(sampleBucket)

    testSettingsStore.write(null)
    expect(registry.readBucket('signIn')).toEqual(rateLimitDefaults.signIn)
  })

  it('counts post-increment within a window and trips strictly above maxAttempts', async () => {
    expect(registry.tryKeyed(rateLimitKey('key', '1'), sampleBucket)).toEqual({ count: 1, exceeded: false })
    expect(registry.tryKeyed(rateLimitKey('key', '1'), sampleBucket)).toEqual({ count: 2, exceeded: false })
    expect(registry.tryKeyed(rateLimitKey('key', '1'), sampleBucket)).toEqual({ count: 3, exceeded: false })
    expect(registry.tryKeyed(rateLimitKey('key', '1'), sampleBucket)).toEqual({ count: 4, exceeded: true })
  })

  it('anchors the window at the first hit and starts a new window after windowSeconds', async () => {
    registry.tryKeyed(rateLimitKey('key', '2'), sampleBucket)
    vi.setSystemTime(T0 + 30_000)
    expect(registry.tryKeyed(rateLimitKey('key', '2'), sampleBucket)).toEqual({ count: 2, exceeded: false })
    vi.setSystemTime(T0 + 59_999)
    expect(registry.tryKeyed(rateLimitKey('key', '2'), sampleBucket)).toEqual({ count: 3, exceeded: false })
    vi.setSystemTime(T0 + 60_000)
    expect(registry.tryKeyed(rateLimitKey('key', '2'), sampleBucket)).toEqual({ count: 1, exceeded: false })
  })

  it('tracks keys independently', async () => {
    registry.tryKeyed(rateLimitKey('key', 'a'), sampleBucket)
    registry.tryKeyed(rateLimitKey('key', 'a'), sampleBucket)
    expect(registry.tryKeyed(rateLimitKey('key', 'b'), sampleBucket)).toEqual({ count: 1, exceeded: false })
  })

  it('rateLimitEntryCount reports live entries and sweeps expired ones', async () => {
    expect(registry.entryCount()).toBe(0)
    registry.tryKeyed(rateLimitKey('key', '1'), sampleBucket)
    registry.tryKeyed(rateLimitKey('key', '2'), sampleBucket)
    registry.tryKeyed(rateLimitKey('key', '2'), sampleBucket)
    expect(registry.entryCount()).toBe(2)

    vi.setSystemTime(T0 + 61_000)
    expect(registry.entryCount()).toBe(0)
  })

  it('sweeps expired entries when the map is full instead of evicting live ones', async () => {
    const bucket = { windowSeconds: 60, maxAttempts: 1 }
    for (let i = 0; i < 10_000; i += 1) {
      registry.tryKeyed(rateLimitKey('spray', `${i}`), bucket)
    }
    expect(registry.entryCount()).toBe(10_000)

    vi.setSystemTime(T0 + 61_000)
    registry.tryKeyed(rateLimitKey('spray', 'new'), bucket)
    expect(registry.entryCount()).toBe(1)
    expect(capturedLogs().some((e) => e.level === 'warn')).toBe(false)
  })

  it('evicts the oldest windows and warns when the map is full of live entries', async () => {
    const bucket = { windowSeconds: 60, maxAttempts: 100 }
    for (let i = 0; i < 10_000; i += 1) {
      registry.tryKeyed(rateLimitKey('spray', `${i}`), bucket)
    }
    registry.tryKeyed(rateLimitKey('spray', 'overflow'), bucket)
    expect(registry.entryCount()).toBe(10_000)
    expect(capturedLogs().filter((e) => e.level === 'warn')).toHaveLength(1)
    expect(registry.tryKeyed(rateLimitKey('spray', 'overflow'), bucket)).toEqual({ count: 2, exceeded: false })
    expect(registry.tryKeyed(rateLimitKey('spray', '0'), bucket)).toEqual({ count: 1, exceeded: false })
  })

  it('covers every public rate-limit entry point', async () => {
    const callables: Array<() => Promise<RateLimitResult>> = [
      () => registry.trySignIn('127.0.0.1'),
      () => registry.tryInvite('127.0.0.1'),
      () => registry.tryInviteByEmail(1, 'a@example.com'),
      () => registry.tryPasswordReset('127.0.0.1'),
      () => registry.tryPasswordResetByEmail('a@example.com'),
      () => registry.tryPasswordResetByTarget(2),
      () => registry.tryCommentPost('127.0.0.1'),
      () => registry.tryCommentPostByEmail('a@example.com'),
      () => registry.tryLikeIncrease('127.0.0.1'),
      () => registry.tryResource('127.0.0.1'),
      () => registry.tryOtpSend('127.0.0.1'),
      () => registry.tryOtpSendByEmail('a@example.com'),
      () => registry.tryOtpVerify('127.0.0.1'),
      () => registry.tryOtpVerifyByEmail('a@example.com'),
      () => registry.trySignInByEmail('a@example.com'),
      () => registry.tryPasskeyAuthBegin('127.0.0.1'),
      () => registry.tryPasskeyAuthFinish('127.0.0.1'),
      () => registry.tryPasskeyRegisterBegin('127.0.0.1'),
      () => registry.tryPasskeyRegisterFinish('127.0.0.1'),
      () => registry.tryPasskeySetForce('127.0.0.1'),
      () => registry.tryPasskeyDelete('127.0.0.1'),
    ]

    for (const callable of callables) {
      const res = await callable()
      expect(res.exceeded).toBe(false)
    }
  })
})

describe('rate-limit — rateLimitIpKey (IPv6 /64 grouping)', () => {
  it('keeps IPv4 keys verbatim', () => {
    expect(rateLimitIpKey('203.0.113.10')).toBe('203.0.113.10')
  })

  it('groups addresses inside one /64 into a single key', () => {
    expect(rateLimitIpKey('2001:db8:abcd:1234::1')).toBe('2001:db8:abcd:1234::/64')
    expect(rateLimitIpKey('2001:db8:abcd:1234:ffff:ffff:ffff:ffff')).toBe('2001:db8:abcd:1234::/64')
    expect(rateLimitIpKey('2001:db8:abcd:1235::1')).not.toBe('2001:db8:abcd:1234::/64')
  })

  it('expands :: and zero-pads missing hextets before grouping', () => {
    expect(rateLimitIpKey('2001:db8::1')).toBe('2001:db8:0:0::/64')
    expect(rateLimitIpKey('::1')).toBe('0:0:0:0::/64')
  })

  it('normalizes IPv4-mapped v6 addresses to the embedded v4 key', () => {
    expect(rateLimitIpKey('::ffff:203.0.113.10')).toBe('203.0.113.10')
  })

  it('shares one counter across a whole /64 (the grouped key trips, not the address)', async () => {
    expect(await registry.tryResource('2001:db8:dead:beef::1')).toEqual(expect.objectContaining({ count: 1 }))
    expect(await registry.tryResource('2001:db8:dead:beef::2')).toEqual(expect.objectContaining({ count: 2 }))
  })
})
