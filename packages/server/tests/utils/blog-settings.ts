import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { getProductionRuntime } from '@kobato/server/infra/runtime'
import { getProcessSettingsStore } from '@kobato/server/infra/settings-holder'
import { deepFreeze } from '@kobato/test/deep-freeze'

export function setBlogSettingsBundleForTests(value: BlogSettingsBundle | null | undefined): void {
  const frozen =
    value == null ? value : value === TEST_BLOG_SETTINGS_BUNDLE ? deepFreeze(value) : deepFreeze(structuredClone(value))
  for (const store of [getProcessSettingsStore(), getProductionRuntime()?.settingsStore]) {
    if (store === undefined) {
      continue
    }
    store.write(frozen)
    store.writeHydration(value === undefined ? undefined : Promise.resolve(value ?? null))
  }
}

export function resetBlogSettingsForTests(): void {
  for (const store of [getProcessSettingsStore(), getProductionRuntime()?.settingsStore]) {
    if (store === undefined) {
      continue
    }
    store.write(null)
    store.writeHydration(undefined)
  }
}
