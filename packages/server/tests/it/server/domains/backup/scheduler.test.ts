import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { openDatabase } from '@kobato/db/sqlite/database'
import { backupJobDefinition } from '@kobato/server/bootstrap/schedulers/backup-scheduler'
import { createAppRuntime } from '@kobato/server/infra/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('backup scheduler policy (pure delay calculation + instance lifecycle)', () => {
  let handle: ReturnType<typeof openDatabase>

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

  function runtimeWith(backup: Record<string, unknown>) {
    return createAppRuntime({
      handle,
      initialSettings: testFixture<typeof TEST_BLOG_SETTINGS_BUNDLE>({
        ...TEST_BLOG_SETTINGS_BUNDLE,
        backup: { ...TEST_BLOG_SETTINGS_BUNDLE.backup, ...backup },
      }),
      jobDefinitions: [],
    })
  }

  it('suspends when scheduled backup is disabled in settings', () => {
    const rt = runtimeWith({ scheduled: { enabled: false, frequency: 'daily' }, retention: { enabled: false } })
    rt.jobs.register(backupJobDefinition)
    rt.jobs.reschedule('backup.scheduler')
    expect(vi.getTimerCount()).toBe(1)
    expect(rt.jobs.taskState('backup')?.suspended).toBe(true)
    rt.jobs.stopAll()
  })

  it('suspends when settings are not hydrated', () => {
    const rt = createAppRuntime({ handle, initialSettings: null, jobDefinitions: [] })
    rt.jobs.register(backupJobDefinition)
    rt.jobs.reschedule('backup.scheduler')
    expect(rt.jobs.taskState('backup')?.suspended).toBe(true)
    expect(vi.getTimerCount()).toBe(1)
    rt.jobs.stopAll()
  })

  it('schedules a timer when daily backup is enabled and stops cleanly on shutdown', () => {
    const rt = runtimeWith({
      scheduled: { enabled: true, frequency: 'daily', hour: 3, minute: 30 },
      retention: { enabled: false },
    })
    rt.jobs.register(backupJobDefinition)
    rt.jobs.startAll()
    expect(vi.getTimerCount()).toBe(1)
    expect(rt.jobs.taskState('backup')?.suspended).toBe(false)
    rt.jobs.stopAll()
    expect(vi.getTimerCount()).toBe(0)
  })
})
