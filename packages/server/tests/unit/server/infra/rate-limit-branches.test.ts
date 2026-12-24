import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  tryCommentPostRateLimit,
  tryCommentPostRateLimitByEmail,
  tryInviteByEmailRateLimit,
  tryInviteRateLimit,
  tryLikeIncreaseRateLimit,
  tryOtpSendByEmailRateLimit,
  tryOtpSendRateLimit,
  tryOtpVerifyByEmailRateLimit,
  tryOtpVerifyRateLimit,
  tryPasskeyAuthBeginRateLimit,
  tryPasskeyAuthFinishRateLimit,
  tryPasskeyDeleteRateLimit,
  tryPasskeyRegisterBeginRateLimit,
  tryPasskeyRegisterFinishRateLimit,
  tryPasskeySetForceRateLimit,
  tryPasswordResetByEmailRateLimit,
  tryPasswordResetByTargetRateLimit,
  tryPasswordResetRateLimit,
  tryRateLimit,
  tryResourceRateLimit,
  trySignInByEmailRateLimit,
  __rateLimitKeysForTests,
  __resetRateLimitsForTests,
} from '../../../../src/infra/rate-limit'

const T0 = new Date('2026-01-01T00:00:00.000Z').getTime()

describe('rate-limit — bucket routing', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    __resetRateLimitsForTests()
  })

  it('routes IP-bound buckets to distinct keys', async () => {
    await tryRateLimit('1.1.1.1')
    await tryInviteRateLimit('1.1.1.1')
    await tryPasswordResetRateLimit('1.1.1.1')
    await tryCommentPostRateLimit('1.1.1.1')
    await tryLikeIncreaseRateLimit('1.1.1.1')
    await tryResourceRateLimit('1.1.1.1')
    await tryOtpSendRateLimit('1.1.1.1')
    await tryOtpVerifyRateLimit('1.1.1.1')
    await tryPasskeyAuthBeginRateLimit('1.1.1.1')
    await tryPasskeyAuthFinishRateLimit('1.1.1.1')
    await tryPasskeyRegisterBeginRateLimit('1.1.1.1')
    await tryPasskeyRegisterFinishRateLimit('1.1.1.1')
    await tryPasskeySetForceRateLimit('1.1.1.1')
    await tryPasskeyDeleteRateLimit('1.1.1.1')

    const keys = __rateLimitKeysForTests()
    expect(new Set(keys).size).toBe(keys.length)
    for (const k of keys) {
      expect(k.startsWith('rate-limit:')).toBe(true)
    }
    expect(keys).toEqual(
      expect.arrayContaining([
        'rate-limit:signin:1.1.1.1',
        'rate-limit:invite:1.1.1.1',
        'rate-limit:password-reset:1.1.1.1',
        'rate-limit:comment-post:1.1.1.1',
        'rate-limit:like-increase:1.1.1.1',
        'rate-limit:resource:1.1.1.1',
        'rate-limit:otp-send:1.1.1.1',
        'rate-limit:otp-verify:1.1.1.1',
        'rate-limit:passkey-auth-begin:1.1.1.1',
        'rate-limit:passkey-auth-finish:1.1.1.1',
        'rate-limit:passkey-register-begin:1.1.1.1',
        'rate-limit:passkey-register-finish:1.1.1.1',
        'rate-limit:passkey-set-force:1.1.1.1',
        'rate-limit:passkey-delete:1.1.1.1',
      ]),
    )
  })

  it('routes email-bound buckets to hashed keys (never raw email)', async () => {
    const email = 'User@Example.COM'
    await trySignInByEmailRateLimit(email)
    await tryCommentPostRateLimitByEmail(email)
    await tryPasswordResetByEmailRateLimit(email)
    await tryOtpSendByEmailRateLimit(email)
    await tryOtpVerifyByEmailRateLimit(email)

    const keys = __rateLimitKeysForTests()
    for (const k of keys) {
      expect(k).not.toContain(email)
      expect(k).not.toContain(email.toLowerCase())
      expect(k).not.toContain('User@Example.COM')
    }
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('normalizes email casing and whitespace into the same counter', async () => {
    const first = await trySignInByEmailRateLimit('User@Example.COM')
    const second = await trySignInByEmailRateLimit('user@example.com')
    const third = await trySignInByEmailRateLimit('  user@example.com  ')
    expect(first.count).toBe(1)
    expect(second.count).toBe(2)
    expect(third.count).toBe(3)
    expect(__rateLimitKeysForTests()).toHaveLength(1)
  })

  it('routes admin+email and target-user-id buckets to their namespaces', async () => {
    await tryInviteByEmailRateLimit(42, 'admin+peer@example.com')
    await tryPasswordResetByTargetRateLimit(99)

    const keys = __rateLimitKeysForTests()
    expect(keys[0].startsWith('rate-limit:invite-email:42:')).toBe(true)
    expect(keys[0]).not.toContain('admin+peer@example.com')
    expect(keys[1]).toBe('rate-limit:password-reset-target:99')
  })

  it('scopes invite-email counters per admin', async () => {
    const email = 'peer@example.com'
    const awaited1 = await tryInviteByEmailRateLimit(1, email)
    expect(awaited1.count).toBe(1)
    const awaited2 = await tryInviteByEmailRateLimit(2, email)
    expect(awaited2.count).toBe(1)
    const awaited3 = await tryInviteByEmailRateLimit(1, email)
    expect(awaited3.count).toBe(2)
  })
})

describe('rate-limit — window + exceed branches', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(T0)
    vi.clearAllMocks()
    __resetRateLimitsForTests()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('reports exceeded=true when the count strictly exceeds maxAttempts', async () => {
    for (let i = 0; i < 60; i += 1) {
      const awaited4 = await tryResourceRateLimit('8.8.8.8')
      expect(awaited4.exceeded).toBe(false)
    }

    const result = await tryResourceRateLimit('8.8.8.8')

    expect(result.count).toBe(61)
    expect(result.exceeded).toBe(true)
  })

  it('reports exceeded=false exactly at the threshold (count === maxAttempts)', async () => {
    expect(await tryInviteByEmailRateLimit(7, 'a@b.c')).toEqual({ count: 1, exceeded: false })
    const awaited5 = await tryInviteByEmailRateLimit(7, 'a@b.c')
    expect(awaited5.exceeded).toBe(false)
    const awaited6 = await tryInviteByEmailRateLimit(7, 'a@b.c')
    expect(awaited6.exceeded).toBe(false)
    const awaited7 = await tryInviteByEmailRateLimit(7, 'a@b.c')
    expect(awaited7.exceeded).toBe(true)
  })

  it('applies the settings-driven windowSeconds to the window length', async () => {
    const awaited8 = await tryResourceRateLimit('10.0.0.1')
    expect(awaited8.count).toBe(1)
    vi.setSystemTime(T0 + 59_000)
    const awaited9 = await tryResourceRateLimit('10.0.0.1')
    expect(awaited9.count).toBe(2)
    vi.setSystemTime(T0 + 61_000)
    const awaited10 = await tryResourceRateLimit('10.0.0.1')
    expect(awaited10.count).toBe(1)
  })
})
