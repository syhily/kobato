import type { ReactNode } from 'react'

import type { AppLocale } from '../../src/floor/i18n/locales'

import { TEST_BLOG_SETTINGS_BUNDLE } from './blog-settings'
type TestTranslator = (
  id: string,
  values?: Record<string, string | number | Date | null | undefined | ReactNode | ((chunks: ReactNode[]) => ReactNode)>,
) => string

import { createIntl, createIntlCache } from 'react-intl'

import { uiMessagesEnUS } from '../../src/floor/i18n/messages/ui/en-US'
import { uiMessagesZhCN } from '../../src/floor/i18n/messages/ui/zh-CN'
import { uiMessagesZhHK } from '../../src/floor/i18n/messages/ui/zh-HK'
import { uiMessagesZhTW } from '../../src/floor/i18n/messages/ui/zh-TW'

const MESSAGES = {
  'en-US': uiMessagesEnUS,
  'zh-CN': uiMessagesZhCN,
  'zh-HK': uiMessagesZhHK,
  'zh-TW': uiMessagesZhTW,
}

export function rootMatchesWithI18n(locale: AppLocale = 'zh-CN'): { id: string; loaderData: unknown }[] {
  return [
    {
      id: 'root',
      loaderData: { blogSettings: TEST_BLOG_SETTINGS_BUNDLE, i18n: { locale, messages: MESSAGES[locale] } },
    },
  ]
}

const intlCache = createIntlCache()
const translators = new Map<AppLocale, TestTranslator>()

export function makeTranslator(locale: AppLocale = 'zh-CN'): TestTranslator {
  const cached = translators.get(locale)
  if (cached !== undefined) {
    return cached
  }
  const intl = createIntl({ locale, messages: MESSAGES[locale], onError: () => undefined }, intlCache)
  const t: TestTranslator = (id, values) => {
    const formatted = intl.formatMessage({ id }, values)
    return typeof formatted === 'string' ? formatted : ''
  }
  translators.set(locale, t)
  return t
}

export const tZhCN = makeTranslator('zh-CN')
