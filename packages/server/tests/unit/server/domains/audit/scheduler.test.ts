import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { openDatabase, type DatabaseHandle } from '@kobato/db/sqlite/database'
import { auditArchiveJobDefinition } from '@kobato/server/bootstrap/schedulers/audit-scheduler'
import { createAppRuntime } from '@kobato/server/infra/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let handle: DatabaseHandle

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

describe('audit archive job definition', () => {
  it('suspends (retries on suspend interval) when settings are not hydrated', () => {
    const rt = createAppRuntime({ handle, initialSettings: null, jobDefinitions: [] })
    rt.jobs.register(auditArchiveJobDefinition)
    rt.jobs.reschedule('audit.scheduler')
    expect(vi.getTimerCount()).toBe(1)
    expect(rt.jobs.taskState('audit-archive')?.suspended).toBe(true)
    rt.jobs.stopAll()
  })

  it('schedules the next 04:00 run with one timer when settings are hydrated', () => {
    const rt = createAppRuntime({
      handle,
      initialSettings: {
        ...TEST_BLOG_SETTINGS_BUNDLE,
        siteIdentity: { ...TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!, timeZone: 'UTC' },
      },
      jobDefinitions: [],
    })
    rt.jobs.register(auditArchiveJobDefinition)
    rt.jobs.reschedule('audit.scheduler')
    expect(vi.getTimerCount()).toBe(1)
    expect(rt.jobs.taskState('audit-archive')?.suspended).toBe(false)
    rt.jobs.stopAll()
    expect(vi.getTimerCount()).toBe(0)
  })
})
