import type { KobatoInklingLabelTable } from './inkling-labels/en-US'
import type { AppLocale } from './locales'

import { kobatoInklingLabelsEnUS } from './inkling-labels/en-US'
import { kobatoInklingLabelsZhCN } from './inkling-labels/zh-CN'
import { kobatoInklingLabelsZhHK } from './inkling-labels/zh-HK'
import { kobatoInklingLabelsZhTW } from './inkling-labels/zh-TW'

const LABELS_BY_LOCALE = {
  'en-US': kobatoInklingLabelsEnUS,
  'zh-HK': kobatoInklingLabelsZhHK,
  'zh-TW': kobatoInklingLabelsZhTW,
  'zh-CN': kobatoInklingLabelsZhCN,
} as const satisfies Record<AppLocale, KobatoInklingLabelTable>

export function inklingLabelsFor(locale: AppLocale): KobatoInklingLabelTable {
  return LABELS_BY_LOCALE[locale]
}
