import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const db = {}

const purgeExpired = vi
  .spyOn(await import('../../../../../src/domains/auth/verification-tokens'), 'purgeExpired')
  .mockResolvedValue(unsafeCast<never>(0))

const PINNED_NOW = new Date('2026-01-15T12:00:00.000Z')

const { setJobHandleGetter, startAllRegisteredJobs, stopAllScheduledJobs } =
  await import('../../../../../src/infra/job-registry')
const { wireJobRunRecorder } = await import('../../../../../src/infra/db/job-run-recorder')
const { nextDailyMaintenanceDelayMs } = await import('../../../../../src/infra/job-timing')
await import('../../../../../src/domains/auth/token-purge-scheduler')

let currentDb = db
setJobHandleGetter({ getDatabaseHandle: () => unsafeCast<never>({ db: currentDb }) })
wireJobRunRecorder({ getDb: () => unsafeCast<never>(currentDb) })

const advanceToNextRun = () => vi.advanceTimersByTimeAsync(nextDailyMaintenanceDelayMs() + 1)

describe('auth token-purge scheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(PINNED_NOW)
    vi.clearAllMocks()
    currentDb = db
    stopAllScheduledJobs()
  })

  afterEach(() => {
    stopAllScheduledJobs()
  })

  it('runs purgeExpired with the lazily-resolved db when the timer fires', async () => {
    startAllRegisteredJobs()
    expect(purgeExpired).not.toHaveBeenCalled()

    const freshDb = {}
    currentDb = freshDb

    await advanceToNextRun()
    expect(purgeExpired).toHaveBeenCalledTimes(1)
    expect(purgeExpired).toHaveBeenCalledWith(freshDb)
  })

  it('reschedules the next run after the job completes', async () => {
    startAllRegisteredJobs()
    await advanceToNextRun()
    expect(purgeExpired).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(1)
    await advanceToNextRun()
    expect(purgeExpired).toHaveBeenCalledTimes(2)
  })

  it('stops the scheduler', () => {
    startAllRegisteredJobs()
    expect(vi.getTimerCount()).toBe(1)
    stopAllScheduledJobs()
    expect(vi.getTimerCount()).toBe(0)
  })
})

afterAll(() => {
  purgeExpired.mockRestore()
})
