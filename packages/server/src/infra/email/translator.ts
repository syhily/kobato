import type { ServerTranslator } from '../i18n'

import { resolveAppLocalization } from '../../floor/settings/app-localization'
import { createServerTranslator } from '../i18n'

export function emailTranslator(): ServerTranslator {
  return createServerTranslator(resolveAppLocalization().locale)
}
