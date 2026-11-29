import type { ServerTranslator } from '@kobato/server/infra/i18n'

import { resolveAppLocalization } from '@kobato/server/floor/settings/app-localization'
import { createServerTranslator } from '@kobato/server/infra/i18n'

export function emailTranslator(): ServerTranslator {
  return createServerTranslator(resolveAppLocalization().locale)
}
