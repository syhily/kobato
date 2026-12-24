import type { Database, SqliteEngine } from '@kobato/db/sqlite/database'

import { drizzle } from 'drizzle-orm/node-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  __resetJobHandleForTests,
  __resetJobRegistrationsForTests,
  jobDb,
  jobHandle,
  registerJob,
  setJobHandleGetter,
  startAllRegisteredJobs,
  stopAllScheduledJobs,
} = await import('@kobato/server/infra/job-registry')
const { __installDevHostStateForTests, __resetDevHostStateForTests } =
  await import('@kobato/server/infra/dev-host-state')

const fakeClient = new DatabaseSync(':memory:')
function fakeHandle(db: Database): SqliteEngine {
  return { db, client: fakeClient, path: ':memory:', inMemory: true, closed: false }
}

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
    const client = new DatabaseSync(':memory:')
    const dbA: Database = drizzle({ client })
    const dbB: Database = drizzle({ client })
    const baseHandle = { client, path: ':memory:', inMemory: true, closed: false }
    let current = { ...baseHandle, db: dbA }
    setJobHandleGetter({ getDatabaseHandle: () => current })

    expect(jobDb()).toBe(dbA)
    current = { ...baseHandle, db: dbB }
    expect(jobDb()).toBe(dbB)
  })

  it('arms every registered job exactly once per start', () => {
    const db: Database = drizzle.mock()
    setJobHandleGetter({ getDatabaseHandle: () => fakeHandle(db) })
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

  it('a registration handle arms a registered-but-unarmed job', () => {
    const db: Database = drizzle.mock()
    setJobHandleGetter({ getDatabaseHandle: () => fakeHandle(db) })
    const run = vi.fn()
    const job = registerJob({ name: 'test.arm-later', nextDelayMs: () => 1_000, run })

    expect(vi.getTimerCount()).toBe(0)
    job.reschedule()
    expect(vi.getTimerCount()).toBe(1)

    vi.advanceTimersByTime(1_000)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('a handle re-times an armed job', async () => {
    const db: Database = drizzle.mock()
    setJobHandleGetter({ getDatabaseHandle: () => fakeHandle(db) })
    const run = vi.fn()
    const nextDelayMs = vi.fn().mockReturnValueOnce(5_000).mockReturnValue(1_000)
    const job = registerJob({ name: 'test.single', nextDelayMs, run })

    job.reschedule()
    vi.advanceTimersByTime(4_999)
    expect(run).not.toHaveBeenCalled()

    job.reschedule()
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('startAllRegisteredJobs re-times an armed job from a fresh delay evaluation', async () => {
    const db: Database = drizzle.mock()
    setJobHandleGetter({ getDatabaseHandle: () => fakeHandle(db) })
    const run = vi.fn()
    const nextDelayMs = vi.fn().mockReturnValueOnce(5_000).mockReturnValue(1_000)
    registerJob({ name: 'test.retimed', nextDelayMs, run })

    startAllRegisteredJobs()
    vi.advanceTimersByTime(4_999)
    expect(run).not.toHaveBeenCalled()

    startAllRegisteredJobs()
    expect(nextDelayMs).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('a run that settles after the handle stopped does not resurrect the stopped instance', async () => {
    const db: Database = drizzle.mock()
    setJobHandleGetter({ getDatabaseHandle: () => fakeHandle(db) })
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const run = vi.fn(() => gate)
    const job = registerJob({ name: 'test.stopped-mid-run', nextDelayMs: () => 1_000, run })
    job.reschedule()

    await vi.advanceTimersByTimeAsync(1_000)
    expect(run).toHaveBeenCalledTimes(1)

    job.stop()

    release()
    await vi.advanceTimersByTimeAsync(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('stop disarms the job but keeps the registration so a later reschedule re-arms it', () => {
    const db: Database = drizzle.mock()
    setJobHandleGetter({ getDatabaseHandle: () => fakeHandle(db) })
    const run = vi.fn()
    const job = registerJob({ name: 'test.stopped', nextDelayMs: () => 1_000, run })
    job.reschedule()
    expect(vi.getTimerCount()).toBe(1)

    job.stop()
    expect(vi.getTimerCount()).toBe(0)

    job.reschedule()
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(1_000)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('startAllRegisteredJobs arms every registered job, including one that was stopped', () => {
    const db: Database = drizzle.mock()
    setJobHandleGetter({ getDatabaseHandle: () => fakeHandle(db) })
    const runA = vi.fn()
    const runB = vi.fn()
    const jobA = registerJob({ name: 'test.all-a', nextDelayMs: () => 1_000, run: runA })
    registerJob({ name: 'test.all-b', nextDelayMs: () => 2_000, run: runB })

    startAllRegisteredJobs()
    expect(vi.getTimerCount()).toBe(2)

    jobA.stop()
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
    const db: Database = drizzle.mock()
    setJobHandleGetter({ getDatabaseHandle: () => fakeHandle(db) })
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
    const db: Database = drizzle.mock()
    setJobHandleGetter({ getDatabaseHandle: () => fakeHandle(db) })
    registerJob({ name: 'test.unarmed', nextDelayMs: () => 1_000, run: vi.fn() })

    registerJob({ name: 'test.unarmed', nextDelayMs: () => 1_000, run: vi.fn() })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('carries the registered entries, armed instances included, to a re-evaluated registry under the dev host', async () => {
    const db: Database = drizzle.mock()
    const run = vi.fn()
    const handle = { getDatabaseHandle: () => fakeHandle(db) }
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
