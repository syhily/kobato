import '@kobato/test/setup/node'
import { setBlogSettingsBundleForTests, TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/base/tests/utils/blog-settings'
import { setAnalyticsQueryExecutor } from '@kobato/db/duckdb/query'
import { __resetSetupTokenForTests } from '@kobato/server/domains/auth/setup-token'
import { afterEach } from 'vitest'

setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)

afterEach(() => {
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  setAnalyticsQueryExecutor(null)
  __resetSetupTokenForTests()
})
