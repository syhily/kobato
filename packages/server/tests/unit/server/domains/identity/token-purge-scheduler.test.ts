import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { openDatabase, type DatabaseHandle } from '@kobato/db/sqlite/database'
import { migrateDatabase } from '@kobato/db/sqlite/migrate'
import { tokenPurgeJob } from '@kobato/server/domains/identity/token-purge-scheduler'
import { createAppRuntime } from '@kobato/server/infra/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let handle: DatabaseHandle

beforeEach(() => {
  vi.useFakeTimers()
  handle = openDatabase(':memory:')
  migrateDatabase(handle.db)
})

afterEach(() => {
  if (!handle.closed) {
    handle.client.close()
  }
  vi.useRealTimers()
})

describe('auth token-purge job', () => {
  it('registers declaratively and stops cleanly when disarmed', () => {
    const rt = createAppRuntime({
      handle,
      initialSettings: {
        ...TEST_BLOG_SETTINGS_BUNDLE,
        siteIdentity: { ...TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!, timeZone: 'UTC' },
      },
      jobDefinitions: [],
    })
    rt.jobs.register(tokenPurgeJob)
    rt.jobs.startAll()
    expect(vi.getTimerCount()).toBe(1)
    rt.jobs.stopAll()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('runNow executes purge against the instance db without external mocks', async () => {
    const rt = createAppRuntime({ handle, initialSettings: TEST_BLOG_SETTINGS_BUNDLE, jobDefinitions: [] })
    rt.jobs.register(tokenPurgeJob)
    await expect(rt.jobs.runNow('auth.token-purge')).resolves.toBeUndefined()
  })
})
