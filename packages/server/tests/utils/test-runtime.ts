import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { openDatabase } from '@kobato/db/sqlite/database'
import { BUILTIN_JOBS } from '@kobato/server/infra/jobs-catalog'
import { createAppRuntime, type AppRuntime } from '@kobato/server/infra/runtime'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'

let cachedTestRuntime: AppRuntime | null = null

export function getTestRuntime(): AppRuntime {
  if (cachedTestRuntime === null || cachedTestRuntime.handle.closed) {
    cachedTestRuntime = createAppRuntime({
      handle: openDatabase(':memory:'),
      initialSettings: TEST_BLOG_SETTINGS_BUNDLE,
      jobDefinitions: BUILTIN_JOBS,
    })
  }
  const live = getBlogSettingsBundleSync()
  if (live !== null) {
    cachedTestRuntime.settingsStore.write(live)
  }
  return cachedTestRuntime
}
