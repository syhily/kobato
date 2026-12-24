import '@kobato/test/setup/node'
import { installZodMessageIds } from '@kobato/api/contracts/zod-message-ids'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { setAnalyticsQueryExecutor } from '@kobato/db/duckdb/query'
import { installWebStreamGlobals } from '@kobato/test/web-streams'
import { afterAll, afterEach } from 'vitest'

import { resetProductStateForTests } from '../../../src/infra/test-state'
import { setBlogSettingsBundleForTests } from '../blog-settings'

installWebStreamGlobals()
installZodMessageIds()
setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)

afterEach(() => {
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  setAnalyticsQueryExecutor(null)
})

afterAll(() => resetProductStateForTests())

afterAll(async () => {
  try {
    const { stopScheduledJobsForTests } = await import('../stop-scheduled-jobs')
    await stopScheduledJobsForTests()
  } catch {}
})
