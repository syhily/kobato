import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { I18nValue } from '@kobato/sdk/document/I18nProvider'

import { formatDate } from '@kobato/api/floor/settings/format'

interface ContentEntityDateOptions {
  published: boolean
  dateIso: string
  locale: AppLocale
  timeZone: string
  t: I18nValue['t']
}

export function formatContentEntityDate(options: ContentEntityDateOptions): string {
  const label = options.published ? options.t('admin.content.publishedAt') : options.t('admin.content.updatedAt')
  const date = formatDate(options.dateIso, {
    locale: options.locale,
    timeZone: options.timeZone,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
  return `${label} ${date}`
}
