import type { Database } from '@kobato/db/sqlite/database'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { MemoryCacheStore } from '../../../../src/infra/cache/memory-store'
import { RateLimitWindowStore } from '../../../../src/infra/rate-limit'

afterEach(() => {
  vi.useRealTimers()
  vi.resetModules()
})

describe('infra/shared-instance — module state isolation vs process sharing', () => {
  it('CallbackSlot keeps a wired callback across module re-evaluations', async () => {
    const first = await import('../../../../src/domains/content/render-warmup')
    const calls: string[] = []
    first.wireContentRenderWarmup((og) => {
      calls.push(og.slug)
    })
    first.warmContentRenderCaches({ slug: 'before', title: '', summary: '', cover: '' })

    vi.resetModules()
    const reloaded = await import('../../../../src/domains/content/render-warmup')
    reloaded.warmContentRenderCaches({ slug: 'after', title: '', summary: '', cover: '' })

    expect(calls).toEqual(['before', 'after'])
  })

  it('shares the rate-limit window across module re-evaluations so counters cannot be reset by a reload', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    const key = 'rate-limit:shared-instance-test'
    const bucket = { windowSeconds: 60, maxAttempts: 5 }

    const first = await import('../../../../src/infra/rate-limit')
    first.__resetRateLimitsForTests()
    const firstHit = await first.tryKeyedRateLimit(key, bucket)
    expect(firstHit.count).toBe(1)

    vi.resetModules()
    const second = await import('../../../../src/infra/rate-limit')
    const secondHit = await second.tryKeyedRateLimit(key, bucket)
    expect(secondHit.count).toBe(2)
    expect(second.rateLimitEntryCount()).toBe(1)
    second.__resetRateLimitsForTests()
  })

  it('RateLimitWindowStore instances are independently testable without touching the shared counter', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    const a = new RateLimitWindowStore()
    const b = new RateLimitWindowStore()
    const bucket = { windowSeconds: 60, maxAttempts: 2 }

    expect(a.consume('k', bucket).exceeded).toBe(false)
    expect(a.consume('k', bucket).exceeded).toBe(false)
    expect(a.consume('k', bucket).exceeded).toBe(true)
    expect(b.consume('k', bucket).exceeded).toBe(false)

    vi.advanceTimersByTime(61_000)
    expect(a.entryCount()).toBe(0)
    expect(a.consume('k', bucket).count).toBe(1)
  })

  it('MemoryCacheStore instances do not share entries and respect per-bucket budgets independently', () => {
    const a = new MemoryCacheStore()
    const b = new MemoryCacheStore()

    a.set('githubAvatar', 'avatar-1', 'shared-value', { expiresAtMs: 0 })
    expect(a.get('githubAvatar', 'avatar-1')).toBe('shared-value')
    expect(b.get('githubAvatar', 'avatar-1')).toBeUndefined()

    a.clearBucket('githubAvatar')
    expect(a.get('githubAvatar', 'avatar-1')).toBeUndefined()
  })

  it('RestoreMachine instances isolate their state machines from one another', () => {
    const deps = {
      drain: async () => undefined,
      prepareForSwap: async () => undefined,
      reopenAfterSwap: async () => unsafeCast<Database>({ fake: 'db' }),
      complete: async () => undefined,
    }
    return import('../../../../src/domains/backup/restore-machine').then(({ RestoreMachine }) => {
      const first = new RestoreMachine()
      const second = new RestoreMachine()
      first.wire(deps)
      second.wire(deps)

      expect(first.tryBegin()).toBe(true)
      expect(first.peekPhase().phase).toBe('draining')
      expect(second.peekPhase().phase).toBe('idle')
      expect(second.tryBegin()).toBe(true)

      first.abortClaim()
      expect(first.peekPhase().phase).toBe('idle')
      expect(second.peekPhase().phase).toBe('draining')
      second.abortClaim()
    })
  })
})
