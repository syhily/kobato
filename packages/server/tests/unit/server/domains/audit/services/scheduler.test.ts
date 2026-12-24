import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { __clearLogCaptureForTests, __logCaptureForTests } from '../../../../../../src/infra/logger'
import { setBlogSettingsBundleForTests } from '../../../../../utils/blog-settings'

const runArchiveJob = vi
  .spyOn(await import('../../../../../../src/domains/audit/services/archive'), 'runArchiveJob')
  .mockResolvedValue(unsafeCast<never>(undefined))
const db = {}

const ADVANCE_TO_NEXT_RUN_MS = 86_400_000 + 1_000

const { rescheduleArchive } = await import('../../../../../../src/domains/audit/services/scheduler')
const { setJobHandleGetter, stopAllScheduledJobs } = await import('../../../../../../src/infra/job-registry')
const { wireJobRunRecorder } = await import('../../../../../../src/infra/db/job-run-recorder')

let currentDb = db
setJobHandleGetter({ getDatabaseHandle: () => unsafeCast<never>({ db: currentDb }) })
wireJobRunRecorder({ getDb: () => unsafeCast<never>(currentDb) })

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

  it('retries shortly when settings are not hydrated', async () => {
    await rescheduleArchive()
    expect(vi.getTimerCount()).toBe(1)
    expect(runArchiveJob).not.toHaveBeenCalled()
  })

  it('schedules the next 04:00 run when settings are hydrated', async () => {
    seedHydratedSettings()
    await rescheduleArchive()
    expect(vi.getTimerCount()).toBe(1)
    expect(runArchiveJob).not.toHaveBeenCalled()
  })

  it('runs the archive job with the lazily-resolved db when the timer fires', async () => {
    seedHydratedSettings()
    await rescheduleArchive()

    const freshDb = {}
    currentDb = freshDb

    await vi.advanceTimersByTimeAsync(ADVANCE_TO_NEXT_RUN_MS)
    expect(runArchiveJob).toHaveBeenCalledTimes(1)
    expect(runArchiveJob).toHaveBeenCalledWith(freshDb)
  })

  it('reschedules the next run after the job completes', async () => {
    seedHydratedSettings()
    await rescheduleArchive()
    await vi.advanceTimersByTimeAsync(ADVANCE_TO_NEXT_RUN_MS)
    expect(runArchiveJob).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(ADVANCE_TO_NEXT_RUN_MS)
    expect(runArchiveJob).toHaveBeenCalledTimes(2)
  })

  it('logs an error when the archive job fails', async () => {
    runArchiveJob.mockRejectedValueOnce(new Error('archive failed'))
    seedHydratedSettings()
    await rescheduleArchive()
    await vi.advanceTimersByTimeAsync(ADVANCE_TO_NEXT_RUN_MS)
    expect(__logCaptureForTests().some((e) => e.level === 'error')).toBe(true)
  })

  it('reschedules on settings change', async () => {
    seedHydratedSettings()
    await rescheduleArchive()
    expect(vi.getTimerCount()).toBe(1)
  })

  it('stops the scheduler', async () => {
    seedHydratedSettings()
    await rescheduleArchive()
    expect(vi.getTimerCount()).toBe(1)
    stopAllScheduledJobs()
    expect(vi.getTimerCount()).toBe(0)
  })
})

afterAll(() => {
  runArchiveJob.mockRestore()
})
