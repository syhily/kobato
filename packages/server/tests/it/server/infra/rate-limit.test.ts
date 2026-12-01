import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import {
  rateLimitEntryCount,
  tryCommentPostRateLimit,
  tryCommentPostRateLimitByEmail,
  tryLikeIncreaseRateLimit,
  tryRateLimit,
  __resetRateLimitsForTests,
} from '@kobato/server/infra/rate-limit'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const T0 = new Date('2026-01-01T00:00:00.000Z').getTime()

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(T0)
  __resetRateLimitsForTests()
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('server/rate-limit — config-driven thresholds', () => {
  it('uses the active settings snapshot for windowSeconds + maxAttempts', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: {
        ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!,
        like: { windowSeconds: 120, maxAttempts: 2 },
      },
    })

    const first = await tryLikeIncreaseRateLimit('1.2.3.4')
    const second = await tryLikeIncreaseRateLimit('1.2.3.4')
    const third = await tryLikeIncreaseRateLimit('1.2.3.4')

    expect(first).toEqual({ count: 1, exceeded: false })
    expect(second).toEqual({ count: 2, exceeded: false })
    expect(third).toEqual({ count: 3, exceeded: true })

    vi.setSystemTime(T0 + 119_000)
    const awaited1 = await tryLikeIncreaseRateLimit('1.2.3.4')
    expect(awaited1.count).toBe(4)
    vi.setSystemTime(T0 + 121_000)
    const awaited2 = await tryLikeIncreaseRateLimit('1.2.3.4')
    expect(awaited2.count).toBe(1)
  })

  it('hot-reloads when the admin saves a new policy mid-process', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: {
        ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!,
        signIn: { windowSeconds: 60, maxAttempts: 3 },
      },
    })
    const awaited3 = await tryRateLimit('5.5.5.5')
    expect(awaited3.exceeded).toBe(false)
    const awaited4 = await tryRateLimit('5.5.5.5')
    expect(awaited4.exceeded).toBe(false)
    const awaited5 = await tryRateLimit('5.5.5.5')
    expect(awaited5.exceeded).toBe(false)
    const awaited6 = await tryRateLimit('5.5.5.5')
    expect(awaited6.exceeded).toBe(true)

    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: {
        ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!,
        signIn: { windowSeconds: 60, maxAttempts: 1 },
      },
    })
    const awaited7 = await tryRateLimit('5.5.5.5')
    expect(awaited7.exceeded).toBe(true)
    const awaited8 = await tryRateLimit('9.9.9.9')
    expect(awaited8.exceeded).toBe(false)
    const awaited9 = await tryRateLimit('9.9.9.9')
    expect(awaited9.exceeded).toBe(true)
  })

  it('falls back to the historical defaults when the snapshot is null (pre-install)', async () => {
    setBlogSettingsBundleForTests(null)

    for (let i = 0; i < 5; i += 1) {
      const awaited10 = await tryRateLimit('7.7.7.7')
      expect(awaited10.exceeded).toBe(false)
    }
    const awaited11 = await tryRateLimit('7.7.7.7')
    expect(awaited11.exceeded).toBe(true)
  })

  it('isolates buckets so the four surfaces never share a counter', async () => {
    await tryRateLimit('11.11.11.11')
    await tryCommentPostRateLimit('11.11.11.11')
    await tryCommentPostRateLimitByEmail('alice@example.com')
    await tryLikeIncreaseRateLimit('11.11.11.11')

    expect(rateLimitEntryCount()).toBe(4)
    const awaited12 = await tryRateLimit('11.11.11.11')
    expect(awaited12.count).toBe(2)
    const awaited13 = await tryCommentPostRateLimit('11.11.11.11')
    expect(awaited13.count).toBe(2)
    const awaited14 = await tryCommentPostRateLimitByEmail('alice@example.com')
    expect(awaited14.count).toBe(2)
    const awaited15 = await tryLikeIncreaseRateLimit('11.11.11.11')
    expect(awaited15.count).toBe(2)
  })
})
