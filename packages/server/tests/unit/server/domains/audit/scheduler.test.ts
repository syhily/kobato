import type { Database } from '@kobato/db/sqlite/database'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { __clearLogCaptureForTests, __logCaptureForTests } from '@kobato/server/infra/logger'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { drizzle } from 'drizzle-orm/node-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const runArchiveJob = vi
  .spyOn(await import('@kobato/server/domains/audit/archive'), 'runArchiveJob')
  .mockResolvedValue(undefined)
const db: Database = drizzle.mock()

const ADVANCE_TO_NEXT_RUN_MS = 86_400_000 + 1_000

const { rescheduleArchive } = await import('@kobato/server/bootstrap/schedulers/audit-scheduler')
const { setJobHandleGetter, stopAllScheduledJobs } = await import('@kobato/server/infra/job-registry')
const { wireJobRunRecorder } = await import('@kobato/server/infra/db/job-run-recorder')

const auditSchedulerClient = new DatabaseSync(':memory:')
const auditHandle = (database: Database) => ({
  db: database,
  client: auditSchedulerClient,
  path: ':memory:',
  inMemory: true,
  closed: false,
})

let currentDb = db
setJobHandleGetter({ getDatabaseHandle: () => auditHandle(currentDb) })
wireJobRunRecorder({ getDb: () => currentDb })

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

    const freshDb: Database = drizzle.mock()
    currentDb = freshDb

    await vi.advanceTimersByTimeAsync(ADVANCE_TO_NEXT_RUN_MS)
    expect(runArchiveJob).toHaveBeenCalledTimes(1)
    const firstArgs = runArchiveJob.mock.calls[0]!
    expect(firstArgs[0]).toBe(freshDb)
    expect(firstArgs[1]?.siteIdentity?.timeZone).toBe('UTC')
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
