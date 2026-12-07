import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { InklingCardMenuLabels, InklingLabelsInput } from '@kobato/inkling/labels/inkling-labels'

type InklingLocaleLabels = InklingLabelsInput & InklingCardMenuLabels

const LABEL_TABLE_LOADERS = {
  'en-US': () => import('@kobato/api/floor/i18n/inkling-labels/en-US').then((table) => table.kobatoInklingLabelsEnUS),
  'zh-CN': () => import('@kobato/api/floor/i18n/inkling-labels/zh-CN').then((table) => table.kobatoInklingLabelsZhCN),
  'zh-HK': () => import('@kobato/api/floor/i18n/inkling-labels/zh-HK').then((table) => table.kobatoInklingLabelsZhHK),
  'zh-TW': () => import('@kobato/api/floor/i18n/inkling-labels/zh-TW').then((table) => table.kobatoInklingLabelsZhTW),
} as const satisfies Record<AppLocale, () => Promise<InklingLocaleLabels>>

export function loadInklingLabels(locale: AppLocale): Promise<InklingLabelsInput> {
  return LABEL_TABLE_LOADERS[locale]()
}
