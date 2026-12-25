import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { RateLimiterRegistry } from '@kobato/server/infra/rate-limit'
import { createSettingsStore } from '@kobato/server/infra/settings-holder'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const testSettingsStore = createSettingsStore(TEST_BLOG_SETTINGS_BUNDLE)
const registry = new RateLimiterRegistry(() => testSettingsStore.bundle())

const T0 = new Date('2026-01-01T00:00:00.000Z').getTime()

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(T0)
  registry.clear()
  testSettingsStore.write(TEST_BLOG_SETTINGS_BUNDLE)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('server/rate-limit — config-driven thresholds', () => {
  it('uses the active settings snapshot for windowSeconds + maxAttempts', async () => {
    testSettingsStore.write({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: {
        ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!,
        like: { windowSeconds: 120, maxAttempts: 2 },
      },
    })

    const first = await registry.tryLikeIncrease('1.2.3.4')
    const second = await registry.tryLikeIncrease('1.2.3.4')
    const third = await registry.tryLikeIncrease('1.2.3.4')

    expect(first).toEqual({ count: 1, exceeded: false })
    expect(second).toEqual({ count: 2, exceeded: false })
    expect(third).toEqual({ count: 3, exceeded: true })

    vi.setSystemTime(T0 + 119_000)
    const awaited1 = await registry.tryLikeIncrease('1.2.3.4')
    expect(awaited1.count).toBe(4)
    vi.setSystemTime(T0 + 121_000)
    const awaited2 = await registry.tryLikeIncrease('1.2.3.4')
    expect(awaited2.count).toBe(1)
  })

  it('hot-reloads when the admin saves a new policy mid-process', async () => {
    testSettingsStore.write({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: {
        ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!,
        signIn: { windowSeconds: 60, maxAttempts: 3 },
      },
    })
    const awaited3 = await registry.trySignIn('5.5.5.5')
    expect(awaited3.exceeded).toBe(false)
    const awaited4 = await registry.trySignIn('5.5.5.5')
    expect(awaited4.exceeded).toBe(false)
    const awaited5 = await registry.trySignIn('5.5.5.5')
    expect(awaited5.exceeded).toBe(false)
    const awaited6 = await registry.trySignIn('5.5.5.5')
    expect(awaited6.exceeded).toBe(true)

    testSettingsStore.write({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: {
        ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!,
        signIn: { windowSeconds: 60, maxAttempts: 1 },
      },
    })
    const awaited7 = await registry.trySignIn('5.5.5.5')
    expect(awaited7.exceeded).toBe(true)
    const awaited8 = await registry.trySignIn('9.9.9.9')
    expect(awaited8.exceeded).toBe(false)
    const awaited9 = await registry.trySignIn('9.9.9.9')
    expect(awaited9.exceeded).toBe(true)
  })

  it('falls back to the historical defaults when the snapshot is null (pre-install)', async () => {
    testSettingsStore.write(null)

    for (let i = 0; i < 5; i += 1) {
      const awaited10 = await registry.trySignIn('7.7.7.7')
      expect(awaited10.exceeded).toBe(false)
    }
    const awaited11 = await registry.trySignIn('7.7.7.7')
    expect(awaited11.exceeded).toBe(true)
  })

  it('isolates buckets so the four surfaces never share a counter', async () => {
    await registry.trySignIn('11.11.11.11')
    await registry.tryCommentPost('11.11.11.11')
    await registry.tryCommentPostByEmail('alice@example.com')
    await registry.tryLikeIncrease('11.11.11.11')

    expect(registry.entryCount()).toBe(4)
    const awaited12 = await registry.trySignIn('11.11.11.11')
    expect(awaited12.count).toBe(2)
    const awaited13 = await registry.tryCommentPost('11.11.11.11')
    expect(awaited13.count).toBe(2)
    const awaited14 = await registry.tryCommentPostByEmail('alice@example.com')
    expect(awaited14.count).toBe(2)
    const awaited15 = await registry.tryLikeIncrease('11.11.11.11')
    expect(awaited15.count).toBe(2)
  })
})
