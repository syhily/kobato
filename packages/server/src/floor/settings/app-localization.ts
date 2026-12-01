import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { RepresentationRevisions } from '@kobato/server/floor/settings/representation-scopes'
import type { BlogSettingsSnapshot } from '@kobato/server/floor/settings/snapshot'

import { DEFAULT_LOCALE } from '@kobato/api/floor/i18n/locales'
import { representationRevisionsFor } from '@kobato/server/floor/settings/representation-scopes'
import { getBlogSettingsSnapshotSync } from '@kobato/server/floor/settings/snapshot'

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

export function resolveAppLocalization(
  snapshot: BlogSettingsSnapshot = getBlogSettingsSnapshotSync(),
): AppLocalization {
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

export function captureAppSnapshot(): AppSnapshot {
  const snapshot = getBlogSettingsSnapshotSync()
  return { settings: snapshot.bundle, localization: resolveAppLocalization(snapshot) }
}

export function createLazyAppSnapshot(): () => AppSnapshot {
  let captured: AppSnapshot | null = null
  return () => {
    captured ??= captureAppSnapshot()
    return captured
  }
}
