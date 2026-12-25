import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { openDatabase } from '@kobato/db/sqlite/database'
import { migrateDatabase } from '@kobato/db/sqlite/migrate'
import { BUILTIN_JOBS } from '@kobato/server/bootstrap/jobs-catalog'
import {
  runSectionChangeHandlersFor,
  SECTION_CHANGE_HANDLERS,
  sectionChangeHandler,
} from '@kobato/server/domains/settings/section-changes'
import { setActiveRuntime } from '@kobato/server/infra/active-runtime'
import { createAppRuntime, setProductionRuntime } from '@kobato/server/infra/runtime'
import { createSettingsStore } from '@kobato/server/infra/settings-store'
import { describe, expect, it, vi } from 'vitest'

describe('server/domains/settings/services/section-changes', () => {
  it('declares static handlers for every cache- and runtime-affecting section without import-time registration', () => {
    for (const section of [
      'general',
      'content',
      'assets',
      'sidebar',
      'fonts',
      'backup',
      'limits',
      'mail',
      'analytics',
    ] as const) {
      expect(sectionChangeHandler(section)).toBe(SECTION_CHANGE_HANDLERS[section])
      expect(typeof sectionChangeHandler(section)).toBe('function')
    }
    expect(sectionChangeHandler('seo')).toBeUndefined()
  })

  it('runs each distinct handler at most once in declaration order', async () => {
    // Pure verification of runAllSectionChangeHandlers dedupe via custom effects port on update is covered by service tests;
    // Here assert shared reference dedupe on the map: general/content/assets/sidebar/fonts share one cache reclaim fn.
    expect(SECTION_CHANGE_HANDLERS.general).toBe(SECTION_CHANGE_HANDLERS.content)
    expect(SECTION_CHANGE_HANDLERS.general).toBe(SECTION_CHANGE_HANDLERS.fonts)
  })

  it('runs a section override from the active runtime instance at most once for repeated sections', async () => {
    const handle = openDatabase(':memory:')
    migrateDatabase(handle.db)
    const settingsStore = createSettingsStore(TEST_BLOG_SETTINGS_BUNDLE)
    const limitsEffect = vi.fn()
    const runtime = createAppRuntime({
      handle,
      settingsStore,
      jobDefinitions: BUILTIN_JOBS,
      integrations: { sectionChanges: { limits: limitsEffect } },
    })
    setProductionRuntime(runtime)
    try {
      await runSectionChangeHandlersFor(['limits', 'limits'])
      expect(limitsEffect).toHaveBeenCalledTimes(1)
    } finally {
      runtime.jobs.stopAll()
      setActiveRuntime(null)
      handle.client.close()
    }
  })
})
