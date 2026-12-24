import type { ServerTranslator } from '@kobato/server/infra/i18n'

import { resolveAppLocalization } from '@kobato/server/floor/settings/app-localization'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { getBlogSettingsSnapshotSync } from '@kobato/server/infra/settings-holder'

export function emailTranslator(): ServerTranslator {
  return createServerTranslator(resolveAppLocalization(getBlogSettingsSnapshotSync()).locale)
}
