import '@kobato/test/setup/node'
import { installZodMessageIds } from '@kobato/api/contracts/zod-message-ids'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { setAnalyticsQueryExecutor } from '@kobato/db/duckdb/query'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { installWebStreamGlobals } from '@kobato/test/web-streams'
import { afterAll, afterEach } from 'vitest'

installWebStreamGlobals()
installZodMessageIds()
setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)

afterEach(() => {
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  setAnalyticsQueryExecutor(null)
})

afterAll(async () => {
  const { resetProductState } = await import('@kobato/server/tests/utils/reset-test-state')
  await resetProductState()
})

afterAll(async () => {
  try {
    const { invalidateMailTransportCache } = await import('@kobato/server/infra/email/sender')
    const { stopScheduledJobsForTests } = await import('@kobato/server/tests/utils/stop-scheduled-jobs')
    await stopScheduledJobsForTests()
    invalidateMailTransportCache()
  } catch {}
})
