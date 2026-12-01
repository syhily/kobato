import '@kobato/test/setup/dom'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { setAnalyticsQueryExecutor } from '@kobato/db/duckdb/query'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { installWebStreamGlobals } from '@kobato/test/web-streams'
import '@tests/utils/settings-mutation-mock'
import { afterEach } from 'vitest'

installWebStreamGlobals()
setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)

afterEach(() => {
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  setAnalyticsQueryExecutor(null)
})
