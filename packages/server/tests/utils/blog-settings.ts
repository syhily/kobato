import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { deepFreeze } from '@kobato/test/deep-freeze'

import { BLOG_SETTINGS_SNAPSHOT_SLOT } from '../../src/floor/settings/snapshot'

export function setBlogSettingsBundleForTests(value: BlogSettingsBundle | null | undefined): void {
  const frozen =
    value == null ? value : value === TEST_BLOG_SETTINGS_BUNDLE ? deepFreeze(value) : deepFreeze(structuredClone(value))
  BLOG_SETTINGS_SNAPSHOT_SLOT.write(frozen)
  BLOG_SETTINGS_SNAPSHOT_SLOT.writeHydration(frozen === undefined ? undefined : Promise.resolve(frozen ?? null))
}

export function resetBlogSettingsForTests(): void {
  BLOG_SETTINGS_SNAPSHOT_SLOT.write(null)
  BLOG_SETTINGS_SNAPSHOT_SLOT.writeHydration(undefined)
}
