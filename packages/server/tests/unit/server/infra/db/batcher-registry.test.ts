import {
  flushAllBatchers,
  getBatcher,
  initAllBatchers,
  registerBatcher,
  requireBatcher,
  resetAllBatchers,
  settleAllBatchers,
} from '@kobato/server/infra/db/batcher-registry'
import { __clearLogCaptureForTests, __logCaptureForTests } from '@kobato/server/infra/logger'
import { drizzle } from 'drizzle-orm/node-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const handle = {
  db: drizzle.mock(),
  client: new DatabaseSync(':memory:'),
  path: ':memory:',
  inMemory: true,
  closed: false,
}

function fakeBatcher() {
  return { flush: vi.fn(async () => ({ committed: 0, deadLettered: 0 })) }
}

describe('server/infra/db/batcher-registry', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    __clearLogCaptureForTests()
    await resetAllBatchers()
  })

  it('initAllBatchers constructs every registered batcher with the handle', () => {
    const batcher = fakeBatcher()
    const init = vi.fn(() => batcher)
    const token = registerBatcher('test-init', init)

    initAllBatchers(handle)

    expect(init).toHaveBeenCalledWith(handle)
    expect(getBatcher(token)).toBe(batcher)
  })

  it('getBatcher returns undefined and requireBatcher throws before initialization', () => {
    const token = registerBatcher('test-uninitialized', () => fakeBatcher())

    expect(getBatcher(token)).toBeUndefined()
    expect(() => requireBatcher(token)).toThrow(
      'test-uninitialized not initialized — call initAllBatchers(handle) first',
    )
  })

  it('re-registering a name replaces the factory and drops the live instance', () => {
    const first = fakeBatcher()
    const second = fakeBatcher()
    const token = registerBatcher('test-reregister', () => first)
    initAllBatchers(handle)
    expect(requireBatcher(token)).toBe(first)

    registerBatcher('test-reregister', () => second)
    expect(getBatcher(token)).toBeUndefined()
  })

  it('re-registering disposes the replaced live instance and resolves lookups via the latest token', () => {
    const first = { ...fakeBatcher(), dispose: vi.fn() }
    const second = fakeBatcher()
    const staleToken = registerBatcher('test-reregister-token', () => first)
    initAllBatchers(handle)

    const freshToken = registerBatcher('test-reregister-token', () => second)
    expect(first.dispose).toHaveBeenCalledOnce()
    expect(getBatcher(staleToken)).toBeUndefined()

    initAllBatchers(handle)
    expect(requireBatcher(freshToken)).toBe(second)
  })

  it('flushAllBatchers flushes in registration order', async () => {
    const first = fakeBatcher()
    const second = fakeBatcher()
    registerBatcher('test-order-1', () => first)
    registerBatcher('test-order-2', () => second)
    initAllBatchers(handle)

    await flushAllBatchers()

    expect(first.flush).toHaveBeenCalledOnce()
    expect(second.flush).toHaveBeenCalledOnce()
    expect(first.flush.mock.invocationCallOrder[0]!).toBeLessThan(second.flush.mock.invocationCallOrder[0]!)
  })

  it('flushAllBatchers prefers the pause-ignoring teardown flush when the batcher exposes one', async () => {
    const batcher = {
      ...fakeBatcher(),
      flushForTeardown: vi.fn(async () => ({ committed: 1, deadLettered: 0 })),
    }
    registerBatcher('test-teardown', () => batcher)
    initAllBatchers(handle)

    await flushAllBatchers()

    expect(batcher.flushForTeardown).toHaveBeenCalledOnce()
    expect(batcher.flush).not.toHaveBeenCalled()
  })

  it('flushAllBatchers isolates failures and never rejects', async () => {
    const failing = {
      flush: vi.fn(async (): Promise<unknown> => {
        throw new Error('flush exploded')
      }),
    }
    const healthy = fakeBatcher()
    registerBatcher('test-fail', () => failing)
    registerBatcher('test-healthy', () => healthy)
    initAllBatchers(handle)

    await expect(flushAllBatchers()).resolves.toBeUndefined()

    expect(healthy.flush).toHaveBeenCalledOnce()
    expect(__logCaptureForTests()).toContainEqual(
      expect.objectContaining({
        level: 'warn',
        msg: 'batcher flush failed; continuing with the rest',
        ctx: { batcher: 'test-fail', err: 'flush exploded' },
      }),
    )
  })

  it('flushAllBatchers skips batchers that are not initialized', async () => {
    const batcher = fakeBatcher()
    registerBatcher('test-skip', () => batcher)

    await flushAllBatchers()

    expect(batcher.flush).not.toHaveBeenCalled()
    expect(__logCaptureForTests().some((e) => e.level === 'warn')).toBe(false)
  })

  it('resetAllBatchers drops instances but keeps registrations', async () => {
    const batcher = fakeBatcher()
    const init = vi.fn(() => batcher)
    const token = registerBatcher('test-reset', init)
    initAllBatchers(handle)
    expect(requireBatcher(token)).toBe(batcher)

    await resetAllBatchers()
    expect(() => requireBatcher(token)).toThrow('test-reset not initialized')

    initAllBatchers(handle)
    expect(init).toHaveBeenCalledTimes(2)
    expect(requireBatcher(token)).toBe(batcher)
  })

  it('resetAllBatchers joins an in-flight flush before resolving', async () => {
    let release!: () => void
    let inflight: Promise<void> | null = new Promise<void>((resolve) => (release = resolve))
    const batcher = { ...fakeBatcher(), settle: vi.fn(() => inflight ?? Promise.resolve()) }
    const token = registerBatcher('test-settle-join', () => batcher)
    initAllBatchers(handle)

    let resolved = false
    const reset = resetAllBatchers().then(() => {
      resolved = true
    })
    expect(() => requireBatcher(token)).toThrow('test-settle-join not initialized')
    await Promise.resolve()
    expect(resolved).toBe(false)

    release()
    inflight = null
    await reset
    expect(resolved).toBe(true)
  })

  it('resetAllBatchers resolves even when an in-flight flush rejects', async () => {
    const batcher = { ...fakeBatcher(), settle: vi.fn(() => Promise.reject(new Error('write exploded'))) }
    registerBatcher('test-settle-reject', () => batcher)
    initAllBatchers(handle)

    await expect(resetAllBatchers()).resolves.toBeUndefined()
  })

  it('settleAllBatchers joins in-flight flushes without dropping instances', async () => {
    const batcher = { ...fakeBatcher(), settle: vi.fn(async () => undefined) }
    const token = registerBatcher('test-settle-keep', () => batcher)
    initAllBatchers(handle)

    await settleAllBatchers()

    expect(batcher.settle).toHaveBeenCalledOnce()
    expect(requireBatcher(token)).toBe(batcher)
  })
})
