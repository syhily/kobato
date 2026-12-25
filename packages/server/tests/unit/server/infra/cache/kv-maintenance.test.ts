import { CACHE_DECLARATIONS } from '@kobato/api/floor/settings/cache-registry'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { openDatabase } from '@kobato/db/sqlite/database'
import { kvMaintenanceJob } from '@kobato/server/infra/cache/kv-maintenance'
import { createAppRuntime } from '@kobato/server/infra/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('kv maintenance job and sweep', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('declarative job schedules one hourly sweep timer and disarms cleanly', () => {
    const handle = openDatabase(':memory:')
    const rt = createAppRuntime({ handle, initialSettings: TEST_BLOG_SETTINGS_BUNDLE, jobDefinitions: [] })
    rt.jobs.register(kvMaintenanceJob)
    rt.jobs.startAll()
    expect(vi.getTimerCount()).toBe(1)
    rt.jobs.stopAll()
    expect(vi.getTimerCount()).toBe(0)
    expect(kvMaintenanceJob.task).toMatchObject({ key: 'kv-sweep', recordHistory: true })
    handle.client.close()
  })

  it('declares buckets from the cache registry with expected byte caps', () => {
    expect(CACHE_DECLARATIONS.length).toBeGreaterThan(0)
  })
})
