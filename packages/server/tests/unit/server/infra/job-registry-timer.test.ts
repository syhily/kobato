import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { openDatabase, type DatabaseHandle } from '@kobato/db/sqlite/database'
import { MAX_TIMER_DELAY_MS } from '@kobato/server/infra/job-scheduler'
import { createAppRuntime } from '@kobato/server/infra/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000

let handle: DatabaseHandle

beforeEach(() => {
  vi.useFakeTimers()
  handle = openDatabase(':memory:')
})

afterEach(() => {
  if (!handle.closed) {
    handle.client.close()
  }
  vi.useRealTimers()
})

function makeScheduler(history?: {
  start: () => number | null
  finish: (runId: number | null, status: 'success' | 'failed', error?: string) => void
}) {
  return createAppRuntime({
    handle,
    initialSettings: TEST_BLOG_SETTINGS_BUNDLE,
    jobHistory: history,
    jobDefinitions: [],
  }).jobs
}

describe('JobScheduler — long-delay chunking', () => {
  it('arms a capped re-evaluation timer instead of the raw delay', () => {
    const scheduler = makeScheduler()
    scheduler.register({ name: 'long-delay', nextDelayMs: () => THIRTY_DAYS_MS, run: vi.fn() })
    scheduler.reschedule('long-delay')
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(3 * MAX_TIMER_DELAY_MS)
    expect(vi.getTimerCount()).toBe(1)
    scheduler.stopAll()
  })

  it('converges to a run once the recomputed delay fits under the cap', async () => {
    const scheduler = makeScheduler()
    const run = vi.fn()
    const nextDelayMs = vi.fn().mockReturnValueOnce(THIRTY_DAYS_MS).mockReturnValue(60_000)
    scheduler.register({ name: 'chunked', nextDelayMs, run })
    scheduler.reschedule('chunked')

    await vi.advanceTimersByTimeAsync(MAX_TIMER_DELAY_MS)
    expect(run).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(run).toHaveBeenCalledTimes(1)
    scheduler.stopAll()
  })
})

describe('JobScheduler — task live state & history', () => {
  it('exposes armed, suspended, and running states through instance taskState', async () => {
    const scheduler = makeScheduler()
    scheduler.register({
      name: 'state-job',
      task: { key: 'backup' },
      nextDelayMs: () => 60_000,
      run: vi.fn(),
    })
    scheduler.reschedule('state-job')
    const armed = scheduler.taskState('backup')
    expect(armed?.suspended).toBe(false)
    expect(armed?.running).toBe(false)
    expect(armed?.nextRunAt).toBeInstanceOf(Date)
    scheduler.stopAll()
  })

  it('marks task suspended when nextDelayMs returns null', () => {
    const scheduler = makeScheduler()
    scheduler.register({ name: 'suspended-job', task: { key: 'backup' }, nextDelayMs: () => null, run: vi.fn() })
    scheduler.reschedule('suspended-job')
    expect(scheduler.taskState('backup')).toEqual({ suspended: true, nextRunAt: null, running: false })
    scheduler.stopAll()
  })

  it('flips running during execution and back when the run settles', async () => {
    const scheduler = makeScheduler()
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    scheduler.register({ name: 'running-job', task: { key: 'backup' }, nextDelayMs: () => 60_000, run: () => gate })
    scheduler.reschedule('running-job')

    vi.advanceTimersByTime(60_000)
    expect(scheduler.taskState('backup')?.running).toBe(true)
    release()
    await vi.advanceTimersByTimeAsync(0)
    expect(scheduler.taskState('backup')?.running).toBe(false)
    scheduler.stopAll()
  })

  it('records success and failure history via the injected history sink', async () => {
    const start = vi.fn(() => 42)
    const finish = vi.fn()
    const scheduler = makeScheduler({ start, finish })

    scheduler.register({
      name: 'history-ok',
      task: { key: 'backup', recordHistory: true },
      nextDelayMs: () => 60_000,
      run: vi.fn(),
    })
    scheduler.reschedule('history-ok')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(start).toHaveBeenCalledWith('backup', 'scheduled')
    expect(finish).toHaveBeenCalledWith(42, 'success')

    scheduler.register({
      name: 'history-fail',
      task: { key: 'backup', recordHistory: true },
      nextDelayMs: () => 60_000,
      run: () => {
        throw new Error('boom')
      },
    })
    scheduler.reschedule('history-fail')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(finish).toHaveBeenCalledWith(42, 'failed', 'boom')
    scheduler.stopAll()
  })

  it('keeps live state untouched across chunked re-arms (>24h)', async () => {
    const scheduler = makeScheduler()
    const nextDelayMs = vi.fn().mockReturnValueOnce(THIRTY_DAYS_MS).mockReturnValue(60_000)
    scheduler.register({ name: 'chunked-state', task: { key: 'backup' }, nextDelayMs, run: vi.fn() })
    scheduler.reschedule('chunked-state')

    expect(scheduler.taskState('backup')).toEqual({ suspended: false, nextRunAt: null, running: false })
    await vi.advanceTimersByTimeAsync(MAX_TIMER_DELAY_MS)
    expect(scheduler.taskState('backup')?.nextRunAt).toBeInstanceOf(Date)
    scheduler.stopAll()
  })
})
