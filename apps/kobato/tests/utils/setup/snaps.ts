import '@kobato/test/setup/snaps'
import { installZodMessageIds } from '@kobato/api/contracts/primitives'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { installWebStreamGlobals } from '@kobato/test/web-streams'
import '@tests/utils/dialog-content-mock'
import '@tests/utils/settings-mutation-mock'
import { afterEach } from 'vitest'

installWebStreamGlobals()
installZodMessageIds()
setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)

afterEach(() => {
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
})
