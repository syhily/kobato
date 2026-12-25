import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { AppLocalization } from '@kobato/server/floor/settings/app-localization'
import type { SettingsStore } from '@kobato/server/infra/settings-store'

import { createLazyAppSnapshot } from '@kobato/server/infra/settings-holder'

export type LocalizationOverride = Pick<AppLocalization, 'locale' | 'timeZone'> &
  Partial<Pick<AppLocalization, 'timeFormat' | 'revision' | 'revisions'>>

export interface LazyAppAccessorsOptions {
  settings?: BlogSettingsBundle | null
  localization?: LocalizationOverride
  store?: SettingsStore
}

interface LazyAppAccessors {
  readonly settings: BlogSettingsBundle | null
  readonly localization: AppLocalization
}

export function lazyAppAccessors({ settings, localization, store }: LazyAppAccessorsOptions = {}): LazyAppAccessors {
  const snapshot = createLazyAppSnapshot(store)
  return {
    get settings() {
      return settings === undefined ? snapshot().settings : settings
    },
    get localization() {
      if (localization === undefined) {
        return snapshot().localization
      }
      const captured = snapshot().localization
      return {
        locale: localization.locale,
        timeZone: localization.timeZone,
        timeFormat: localization.timeFormat ?? null,
        revision: localization.revision ?? captured.revision,
        revisions: localization.revisions ?? captured.revisions,
      }
    },
  }
}
