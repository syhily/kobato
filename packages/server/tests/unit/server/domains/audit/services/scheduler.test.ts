import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { __clearLogCaptureForTests, __logCaptureForTests } from '@kobato/server/infra/logger'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const runArchiveJob = vi
  .spyOn(await import('@kobato/server/domains/audit/services/archive'), 'runArchiveJob')
  .mockResolvedValue(unsafeCast<never>(undefined))
const db = {}

const ADVANCE_TO_NEXT_RUN_MS = 86_400_000 + 1_000

const { rescheduleArchive } = await import('@kobato/server/domains/audit/services/scheduler')
const { scheduleRegisteredJob, setJobHandleGetter } = await import('@kobato/server/infra/job-registry')
const { stopAllScheduledJobs } = await import('@kobato/server/infra/scheduler-utils')

let currentDb = db
setJobHandleGetter({ getDatabaseHandle: () => unsafeCast<never>({ db: currentDb }) })

function seedHydratedSettings() {
  setBlogSettingsBundleForTests({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    siteIdentity: { ...TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!, timeZone: 'UTC' },
  })
}

describe('audit scheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    __clearLogCaptureForTests()
    currentDb = db
    setBlogSettingsBundleForTests(null)
    stopAllScheduledJobs()
  })

  afterEach(() => {
    stopAllScheduledJobs()
  })

  it('retries shortly when settings are not hydrated', () => {
    scheduleRegisteredJob('audit.scheduler')
    expect(vi.getTimerCount()).toBe(1)
    expect(runArchiveJob).not.toHaveBeenCalled()
  })

  it('schedules the next 04:00 run when settings are hydrated', () => {
    seedHydratedSettings()
    scheduleRegisteredJob('audit.scheduler')
    expect(vi.getTimerCount()).toBe(1)
    expect(runArchiveJob).not.toHaveBeenCalled()
  })

  it('runs the archive job with the lazily-resolved db when the timer fires', async () => {
    seedHydratedSettings()
    scheduleRegisteredJob('audit.scheduler')

    const freshDb = {}
    currentDb = freshDb

    await vi.advanceTimersByTimeAsync(ADVANCE_TO_NEXT_RUN_MS)
    expect(runArchiveJob).toHaveBeenCalledTimes(1)
    expect(runArchiveJob).toHaveBeenCalledWith(freshDb)
  })

  it('reschedules the next run after the job completes', async () => {
    seedHydratedSettings()
    scheduleRegisteredJob('audit.scheduler')
    await vi.advanceTimersByTimeAsync(ADVANCE_TO_NEXT_RUN_MS)
    expect(runArchiveJob).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(ADVANCE_TO_NEXT_RUN_MS)
    expect(runArchiveJob).toHaveBeenCalledTimes(2)
  })

  it('logs an error when the archive job fails', async () => {
    runArchiveJob.mockRejectedValueOnce(new Error('archive failed'))
    seedHydratedSettings()
    scheduleRegisteredJob('audit.scheduler')
    await vi.advanceTimersByTimeAsync(ADVANCE_TO_NEXT_RUN_MS)
    expect(__logCaptureForTests().some((e) => e.level === 'error')).toBe(true)
  })

  it('reschedules on settings change', async () => {
    seedHydratedSettings()
    await rescheduleArchive()
    expect(vi.getTimerCount()).toBe(1)
  })

  it('stops the scheduler', () => {
    seedHydratedSettings()
    scheduleRegisteredJob('audit.scheduler')
    expect(vi.getTimerCount()).toBe(1)
    stopAllScheduledJobs()
    expect(vi.getTimerCount()).toBe(0)
  })
})

afterAll(() => {
  runArchiveJob.mockRestore()
})
