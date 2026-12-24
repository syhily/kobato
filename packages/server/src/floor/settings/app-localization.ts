import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { RepresentationRevisions } from '@kobato/server/floor/settings/representation-scopes'
export interface BlogSettingsSnapshot {
  bundle: BlogSettingsBundle | null
  revision: string
}

import { DEFAULT_LOCALE } from '@kobato/api/floor/i18n/locales'
import { representationRevisionsFor } from '@kobato/server/floor/settings/representation-scopes'

export interface AppLocalization {
  locale: AppLocale
  timeZone: string
  timeFormat: string | null
  revision: string
  revisions: RepresentationRevisions
}

export interface AppSnapshot {
  settings: BlogSettingsBundle | null
  localization: AppLocalization
}

export const PRE_INSTALL_TIME_ZONE = 'UTC'

export function resolveAppLocalization(snapshot: BlogSettingsSnapshot): AppLocalization {
  const siteIdentity = snapshot.bundle?.siteIdentity
  if (siteIdentity === null || siteIdentity === undefined) {
    return {
      locale: DEFAULT_LOCALE,
      timeZone: PRE_INSTALL_TIME_ZONE,
      timeFormat: null,
      revision: snapshot.revision,
      revisions: representationRevisionsFor(snapshot.bundle),
    }
  }
  return {
    locale: siteIdentity.locale,
    timeZone: siteIdentity.timeZone,
    timeFormat: siteIdentity.timeFormat,
    revision: snapshot.revision,
    revisions: representationRevisionsFor(snapshot.bundle),
  }
}

export function buildAppSnapshot(snapshot: BlogSettingsSnapshot): AppSnapshot {
  return { settings: snapshot.bundle, localization: resolveAppLocalization(snapshot) }
}
