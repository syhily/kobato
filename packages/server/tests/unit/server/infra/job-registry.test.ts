import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  __resetJobHandleForTests,
  __resetJobRegistrationsForTests,
  jobDb,
  jobHandle,
  registerJob,
  rescheduleJob,
  setJobHandleGetter,
  startAllRegisteredJobs,
  stopAllScheduledJobs,
  stopJob,
} = await import('@kobato/server/infra/job-registry')
const { __installDevHostStateForTests, __resetDevHostStateForTests } =
  await import('@kobato/server/infra/dev-host-state')

describe('job registry', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    stopAllScheduledJobs()
    __resetJobRegistrationsForTests()
    __resetJobHandleForTests()
  })

  afterEach(() => {
    stopAllScheduledJobs()
    __resetJobRegistrationsForTests()
    __resetDevHostStateForTests()
    vi.resetModules()
    vi.useRealTimers()
  })

  it('throws when a job evaluates before the handle getter is wired', () => {
    expect(() => jobHandle()).toThrow('background job evaluated before the database handle was wired')
    expect(() => jobDb()).toThrow('background job evaluated before the database handle was wired')
  })

  it('exposes the wired db lazily', () => {
    const dbA = {}
    const dbB = {}
    let current = { db: dbA }
    setJobHandleGetter({ getDatabaseHandle: () => unsafeCast<never>(current) })

    expect(jobDb()).toBe(dbA)
    current = { db: dbB }
    expect(jobDb()).toBe(dbB)
  })

  it('arms every registered job exactly once per start', () => {
    const db = {}
    setJobHandleGetter({ getDatabaseHandle: () => unsafeCast<never>({ db }) })
    const run = vi.fn()
    registerJob({ name: 'test.job-a', nextDelayMs: () => 1_000, run })
    registerJob({ name: 'test.job-b', nextDelayMs: () => 2_000, run })

    startAllRegisteredJobs()
    expect(vi.getTimerCount()).toBe(2)

    startAllRegisteredJobs()
    expect(vi.getTimerCount()).toBe(2)

    vi.advanceTimersByTime(1_000)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('rescheduleJob arms a registered-but-unarmed job', () => {
    const db = {}
    setJobHandleGetter({ getDatabaseHandle: () => unsafeCast<never>({ db }) })
    const run = vi.fn()
    registerJob({ name: 'test.arm-later', nextDelayMs: () => 1_000, run })

    expect(vi.getTimerCount()).toBe(0)
    rescheduleJob('test.arm-later')
    expect(vi.getTimerCount()).toBe(1)

    vi.advanceTimersByTime(1_000)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('rescheduleJob re-times an armed job and ignores unknown names', async () => {
    const db = {}
    setJobHandleGetter({ getDatabaseHandle: () => unsafeCast<never>({ db }) })
    const run = vi.fn()
    const nextDelayMs = vi.fn().mockReturnValueOnce(5_000).mockReturnValue(1_000)
    registerJob({ name: 'test.single', nextDelayMs, run })

    rescheduleJob('test.single')
    vi.advanceTimersByTime(4_999)
    expect(run).not.toHaveBeenCalled()

    rescheduleJob('test.single')
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(run).toHaveBeenCalledTimes(1)

    expect(() => rescheduleJob('test.never-registered')).not.toThrow()
    expect(vi.getTimerCount()).toBe(1)
  })

  it('a run that settles after stopJob does not resurrect the stopped instance', async () => {
    const db = {}
    setJobHandleGetter({ getDatabaseHandle: () => unsafeCast<never>({ db }) })
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const run = vi.fn(() => gate)
    registerJob({ name: 'test.stopped-mid-run', nextDelayMs: () => 1_000, run })
    rescheduleJob('test.stopped-mid-run')

    await vi.advanceTimersByTimeAsync(1_000)
    expect(run).toHaveBeenCalledTimes(1)

    stopJob('test.stopped-mid-run')

    release()
    await vi.advanceTimersByTimeAsync(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('stopJob disarms the job but keeps the registration so a later rescheduleJob re-arms it', () => {
    const db = {}
    setJobHandleGetter({ getDatabaseHandle: () => unsafeCast<never>({ db }) })
    const run = vi.fn()
    registerJob({ name: 'test.stopped', nextDelayMs: () => 1_000, run })
    rescheduleJob('test.stopped')
    expect(vi.getTimerCount()).toBe(1)

    stopJob('test.stopped')
    expect(vi.getTimerCount()).toBe(0)

    rescheduleJob('test.stopped')
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(1_000)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('startAllRegisteredJobs arms every registered job, including one that was stopped', () => {
    const db = {}
    setJobHandleGetter({ getDatabaseHandle: () => unsafeCast<never>({ db }) })
    const runA = vi.fn()
    const runB = vi.fn()
    registerJob({ name: 'test.all-a', nextDelayMs: () => 1_000, run: runA })
    registerJob({ name: 'test.all-b', nextDelayMs: () => 2_000, run: runB })

    startAllRegisteredJobs()
    expect(vi.getTimerCount()).toBe(2)

    stopJob('test.all-a')
    expect(vi.getTimerCount()).toBe(1)

    startAllRegisteredJobs()
    expect(vi.getTimerCount()).toBe(2)
    vi.advanceTimersByTime(1_000)
    expect(runA).toHaveBeenCalledTimes(1)
    expect(runB).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1_000)
    expect(runB).toHaveBeenCalledTimes(1)
  })

  it('re-registering a name replaces the entry and keeps an armed job armed exactly once', () => {
    const db = {}
    setJobHandleGetter({ getDatabaseHandle: () => unsafeCast<never>({ db }) })
    const runV1 = vi.fn()
    const runV2 = vi.fn()
    registerJob({ name: 'test.replaced', nextDelayMs: () => 10_000, run: runV1 })

    startAllRegisteredJobs()
    expect(vi.getTimerCount()).toBe(1)
    registerJob({ name: 'test.replaced', nextDelayMs: () => 1_000, run: runV2 })
    expect(vi.getTimerCount()).toBe(1)

    startAllRegisteredJobs()
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(1_000)
    expect(runV1).not.toHaveBeenCalled()
    expect(runV2).toHaveBeenCalledTimes(1)
  })

  it('re-registering an unarmed name leaves the entry unarmed', () => {
    const db = {}
    setJobHandleGetter({ getDatabaseHandle: () => unsafeCast<never>({ db }) })
    registerJob({ name: 'test.unarmed', nextDelayMs: () => 1_000, run: vi.fn() })

    registerJob({ name: 'test.unarmed', nextDelayMs: () => 1_000, run: vi.fn() })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('carries the registered entries, armed instances included, to a re-evaluated registry under the dev host', async () => {
    const db = {}
    const run = vi.fn()
    const handle = { getDatabaseHandle: () => unsafeCast<never>({ db }) }
    __installDevHostStateForTests()
    vi.resetModules()
    const first = await import('@kobato/server/infra/job-registry')
    first.setJobHandleGetter(handle)
    first.registerJob({ name: 'test.carried', nextDelayMs: () => 10_000, run })
    first.startAllRegisteredJobs()
    expect(vi.getTimerCount()).toBe(1)

    vi.resetModules()
    const next = await import('@kobato/server/infra/job-registry')
    next.setJobHandleGetter(handle)
    next.registerJob({ name: 'test.carried', nextDelayMs: () => 10_000, run })
    next.startAllRegisteredJobs()
    expect(vi.getTimerCount()).toBe(1)

    vi.advanceTimersByTime(10_000)
    expect(run).toHaveBeenCalledTimes(1)
    __resetJobRegistrationsForTests()
  })
})
