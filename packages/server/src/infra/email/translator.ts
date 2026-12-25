import type { ServerTranslator } from '@kobato/server/infra/i18n'

import { createServerTranslator } from '@kobato/server/infra/i18n'
import { getSettingsReader } from '@kobato/server/infra/settings-holder'

export function emailTranslator(): ServerTranslator {
  return createServerTranslator(getSettingsReader().locale())
}
