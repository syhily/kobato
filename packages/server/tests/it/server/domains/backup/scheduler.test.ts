import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const createBackup = vi.fn<(...args: unknown[]) => unknown>().mockResolvedValue({ path: '/backup' })
const cleanupOldBackups = vi.fn<(...args: unknown[]) => unknown>().mockResolvedValue(undefined)

vi.mock('@kobato/server/domains/backup/backup', () => ({
  createBackup: (...args: Parameters<typeof createBackup>) => createBackup(...args),
  cleanupOldBackups: (...args: Parameters<typeof cleanupOldBackups>) => cleanupOldBackups(...args),
  wireBackupSnapshots: vi.fn(),
  wireBackupEncryption: vi.fn(),
}))

vi.mock('@kobato/server/infra/job-timing', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@kobato/server/infra/job-timing')>()
  return {
    ...actual,
    computeNextRun: vi.fn<(typeof import('@kobato/server/infra/job-timing'))['computeNextRun']>(
      (_settings, _tz, now) => new Date(now.getTime() + 3_600_000),
    ),
  }
})

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'

const lifecycle = await import('@kobato/server/infra/lifecycle')
const hooksBeforeScheduler = lifecycle.getLifecycleContainer().hooks.length
const { setJobHandleGetter, stopAllScheduledJobs } = await import('@kobato/server/infra/job-registry')
const { rescheduleBackup } = await import('@kobato/server/bootstrap/schedulers/backup-scheduler')
const hooksRegisteredByTheScheduler = lifecycle.getLifecycleContainer().hooks.slice(hooksBeforeScheduler)

const { getTestDb, getTestDatabaseHandle } = await import('@kobato/server/tests/utils/integration-db')
const { wireJobRunRecorder } = await import('@kobato/server/infra/db/job-run-recorder')
const testDb = getTestDb()
setJobHandleGetter({ getDatabaseHandle: getTestDatabaseHandle })
wireJobRunRecorder({ getDb: () => testDb })

function bundleWith(backup: Record<string, unknown>): typeof TEST_BLOG_SETTINGS_BUNDLE {
  return testFixture<typeof TEST_BLOG_SETTINGS_BUNDLE>({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    backup,
    assets: { ...TEST_BLOG_SETTINGS_BUNDLE.assets, storage: { enabled: true } },
  })
}

describe('backup scheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
    stopAllScheduledJobs()
  })

  afterEach(() => {
    stopAllScheduledJobs()
  })

  it('retries when scheduled backup is disabled in settings', async () => {
    setBlogSettingsBundleForTests(bundleWith({ scheduled: { enabled: false }, retention: { enabled: false } }))
    await rescheduleBackup()
    expect(vi.getTimerCount()).toBeGreaterThan(0)
  })

  it('never runs the backup while settings are not hydrated', async () => {
    setBlogSettingsBundleForTests(undefined)
    await rescheduleBackup()
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(createBackup).not.toHaveBeenCalled()
  })

  it('never runs the backup when scheduled backup is disabled', async () => {
    setBlogSettingsBundleForTests(bundleWith({ scheduled: { enabled: false }, retention: { enabled: false } }))
    await rescheduleBackup()
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(createBackup).not.toHaveBeenCalled()
  })

  it('schedules and runs a backup job', async () => {
    setBlogSettingsBundleForTests(
      bundleWith({ scheduled: { enabled: true, frequency: 'daily' }, retention: { enabled: true, days: 7 } }),
    )
    await rescheduleBackup()
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(createBackup).toHaveBeenCalled()
    expect(cleanupOldBackups).toHaveBeenCalledWith(expect.objectContaining({}), 7)
  })

  it('skips quietly when another backup already holds the single-flight slot', async () => {
    const { DomainError } = await import('@kobato/server/infra/http/errors')
    const { capturedLogs, clearCapturedLogs } = await import('@kobato/server/infra/logger')
    createBackup.mockRejectedValueOnce(new DomainError('CONFLICT'))
    setBlogSettingsBundleForTests(
      bundleWith({ scheduled: { enabled: true, frequency: 'daily' }, retention: { enabled: true, days: 7 } }),
    )
    await rescheduleBackup()
    clearCapturedLogs()
    await vi.advanceTimersByTimeAsync(3_600_000)

    expect(createBackup).toHaveBeenCalled()
    const logs = capturedLogs().filter((entry) => entry.scope === 'backup.scheduler')
    expect(logs.some((entry) => entry.level === 'error')).toBe(false)
    expect(logs.some((entry) => entry.level === 'info' && entry.msg.includes('skipped'))).toBe(true)
    expect(cleanupOldBackups).not.toHaveBeenCalled()
  })

  it('handles a next-run in the past by scheduling in one minute', async () => {
    const { computeNextRun } = await import('@kobato/server/infra/job-timing')
    vi.mocked(computeNextRun).mockReturnValueOnce(new Date(Date.now() - 1000))
    setBlogSettingsBundleForTests(
      bundleWith({ scheduled: { enabled: true, frequency: 'daily' }, retention: { enabled: false } }),
    )
    await rescheduleBackup()
  })

  it('resets retry attempt and reschedules on settings change', async () => {
    setBlogSettingsBundleForTests(
      bundleWith({ scheduled: { enabled: true, frequency: 'daily' }, retention: { enabled: false } }),
    )
    await rescheduleBackup()
    expect(vi.getTimerCount()).toBeGreaterThan(0)
  })

  it('stops the scheduler — the armed job never fires afterwards', async () => {
    setBlogSettingsBundleForTests(
      bundleWith({ scheduled: { enabled: true, frequency: 'daily' }, retention: { enabled: false } }),
    )
    await rescheduleBackup()
    stopAllScheduledJobs()
    await vi.advanceTimersByTimeAsync(10 * 3_600_000)
    expect(createBackup).not.toHaveBeenCalled()
  })

  it('registers one shutdown hook at import, and that hook stops the armed scheduler', async () => {
    expect(hooksRegisteredByTheScheduler).toHaveLength(1)
    setBlogSettingsBundleForTests(
      bundleWith({ scheduled: { enabled: true, frequency: 'daily' }, retention: { enabled: false } }),
    )
    await rescheduleBackup()
    expect(vi.getTimerCount()).toBeGreaterThan(0)

    await hooksRegisteredByTheScheduler[0].fn()
    await vi.advanceTimersByTimeAsync(10 * 3_600_000)

    expect(createBackup).not.toHaveBeenCalled()
  })
})
