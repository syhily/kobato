import type { DatabaseHandle } from '@kobato/db/sqlite/database'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { openDatabase } from '@kobato/db/sqlite/database'
import { JobScheduler, type JobDefinition } from '@kobato/server/infra/job-scheduler'
import { RateLimiterRegistry } from '@kobato/server/infra/rate-limit'
import { createAppRuntime, type AppRuntime } from '@kobato/server/infra/runtime'
import { createSettingsStore } from '@kobato/server/infra/settings-holder'
import { StorageRegistry } from '@kobato/server/infra/storage/registry'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let handle: DatabaseHandle
let runtime: AppRuntime
let scheduler: JobScheduler

function makeDef(name: string, nextDelayMs: number | (() => number | null), run: JobDefinition['run']): JobDefinition {
  return {
    name,
    nextDelayMs: typeof nextDelayMs === 'function' ? nextDelayMs : () => nextDelayMs,
    run,
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  handle = openDatabase(':memory:')
  const _settings = createSettingsStore(TEST_BLOG_SETTINGS_BUNDLE)
  runtime = createAppRuntime({ handle, initialSettings: TEST_BLOG_SETTINGS_BUNDLE, jobDefinitions: [] })
  scheduler = runtime.jobs
})

afterEach(() => {
  scheduler.stopAll()
  if (!handle.closed) {
    handle.client.close()
  }
  vi.useRealTimers()
})

describe('JobScheduler (instance-scoped)', () => {
  it('keeps two scheduler instances completely isolated from one another', () => {
    const other = new JobScheduler({
      getHandle: () => handle,
      settings: createSettingsStore(TEST_BLOG_SETTINGS_BUNDLE),
      storage: schedulerDepsStorage(),
      rateLimits: new RateLimiterRegistry(() => null),
    })
    const runA = vi.fn()
    const runB = vi.fn()
    scheduler.register(makeDef('isolated.a', 1_000, runA))
    other.register(makeDef('isolated.a', 1_000, runB))

    scheduler.startAll()
    expect(vi.getTimerCount()).toBe(1)
    expect(other.list()).toHaveLength(1)
    other.stopAll()
  })

  it('arms every registered job exactly once per start', async () => {
    const run = vi.fn()
    scheduler.register(makeDef('job-a', 1_000, run))
    scheduler.register(makeDef('job-b', 2_000, run))

    scheduler.startAll()
    expect(vi.getTimerCount()).toBe(2)

    scheduler.startAll()
    expect(vi.getTimerCount()).toBe(2)

    await vi.advanceTimersByTimeAsync(1_000)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('arms a registered-but-unstarted job via reschedule', async () => {
    const run = vi.fn()
    scheduler.register(makeDef('arm-later', 1_000, run))

    expect(vi.getTimerCount()).toBe(0)
    scheduler.reschedule('arm-later')
    expect(vi.getTimerCount()).toBe(1)

    await vi.advanceTimersByTimeAsync(1_000)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('re-times an armed job from a fresh delay evaluation on reschedule', async () => {
    const run = vi.fn()
    const nextDelayMs = vi.fn().mockReturnValueOnce(5_000).mockReturnValue(1_000)
    scheduler.register({ name: 'single', nextDelayMs, run })

    scheduler.reschedule('single')
    await vi.advanceTimersByTimeAsync(4_999)
    expect(run).not.toHaveBeenCalled()

    scheduler.reschedule('single')
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('a run that settles after stop does not reschedule the stopped job', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const run = vi.fn(() => gate)
    scheduler.register(makeDef('stopped-mid-run', 1_000, run))
    scheduler.reschedule('stopped-mid-run')

    await vi.advanceTimersByTimeAsync(1_000)
    expect(run).toHaveBeenCalledTimes(1)

    scheduler.stop('stopped-mid-run')
    release()
    await vi.advanceTimersByTimeAsync(10)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('re-registering an armed name replaces the timer with the new definition', async () => {
    const runV1 = vi.fn()
    const runV2 = vi.fn()
    scheduler.register(makeDef('replaced', 10_000, runV1))
    scheduler.startAll()
    expect(vi.getTimerCount()).toBe(1)

    scheduler.register(makeDef('replaced', 1_000, runV2))
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(runV1).not.toHaveBeenCalled()
    expect(runV2).toHaveBeenCalledTimes(1)
  })

  it('re-registering while unstarted leaves the new definition unarmed', () => {
    scheduler.register(makeDef('unarmed', 1_000, vi.fn()))
    scheduler.register(makeDef('unarmed', 1_000, vi.fn()))
    expect(vi.getTimerCount()).toBe(0)
  })

  it('runNow executes a registered job immediately without timers', async () => {
    const run = vi.fn()
    scheduler.register(makeDef('manual-run', 60_000, run))
    await scheduler.runNow('manual-run')
    expect(run).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })
})

function schedulerDepsStorage() {
  return new StorageRegistry({ getStorageDir: () => '/tmp/kobato-test-storage', getS3Config: () => undefined })
}
