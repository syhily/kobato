import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { getProductionRuntime } from '@kobato/server/infra/runtime'
import { BLOG_SETTINGS_SNAPSHOT_SLOT } from '@kobato/server/infra/settings-holder'
import { deepFreeze } from '@kobato/test/deep-freeze'

export function setBlogSettingsBundleForTests(value: BlogSettingsBundle | null | undefined): void {
  const frozen =
    value == null ? value : value === TEST_BLOG_SETTINGS_BUNDLE ? deepFreeze(value) : deepFreeze(structuredClone(value))
  BLOG_SETTINGS_SNAPSHOT_SLOT.write(frozen)
  BLOG_SETTINGS_SNAPSHOT_SLOT.writeHydration(frozen === undefined ? undefined : Promise.resolve(frozen ?? null))
  const rt = getProductionRuntime()
  if (rt !== null) {
    rt.settingsStore.write(frozen)
    rt.settingsStore.writeHydration(frozen === undefined ? undefined : Promise.resolve(frozen ?? null))
  }
}

export function resetBlogSettingsForTests(): void {
  BLOG_SETTINGS_SNAPSHOT_SLOT.write(null)
  BLOG_SETTINGS_SNAPSHOT_SLOT.writeHydration(undefined)
}
