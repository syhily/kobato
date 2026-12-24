import { BASE_LOCALE, type AppLocale } from '@kobato/api/floor/i18n/locales'
import { describe, expect, it } from 'vitest'

import { serverMessagesEnUS } from '../../../../../src/floor/i18n/messages/server/en-US'
import { serverMessagesZhCN } from '../../../../../src/floor/i18n/messages/server/zh-CN'
import { serverMessagesZhHK } from '../../../../../src/floor/i18n/messages/server/zh-HK'
import { serverMessagesZhTW } from '../../../../../src/floor/i18n/messages/server/zh-TW'

type MessageTable = Readonly<Record<string, string>>
type Catalogs = Readonly<Record<AppLocale, MessageTable>>
type LocalizedLocale = Exclude<AppLocale, 'en-US'>

const NAMESPACES: Readonly<Record<string, Catalogs>> = {
  server: {
    'en-US': serverMessagesEnUS,
    'zh-CN': serverMessagesZhCN,
    'zh-HK': serverMessagesZhHK,
    'zh-TW': serverMessagesZhTW,
  },
}

const LOCALIZED: readonly LocalizedLocale[] = ['zh-CN', 'zh-HK', 'zh-TW']

const HAN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/

const SHARED_WITH_ENGLISH: readonly string[] = ['server:email.common.copyright']

const SHARED_WITH_ENGLISH_BY_LOCALE: Readonly<Record<LocalizedLocale, readonly string[]>> = {
  'zh-CN': SHARED_WITH_ENGLISH,
  'zh-HK': SHARED_WITH_ENGLISH,
  'zh-TW': SHARED_WITH_ENGLISH,
}

const HAN_IN_ENGLISH: readonly string[] = []

function keysWhere(locale: AppLocale, predicate: (value: string | undefined, baseline: string) => boolean): string[] {
  const keys: string[] = []
  for (const [namespace, catalogs] of Object.entries(NAMESPACES)) {
    const baseline = catalogs[BASE_LOCALE]
    for (const key of Object.keys(baseline)) {
      if (predicate(catalogs[locale][key], baseline[key])) {
        keys.push(`${namespace}:${key}`)
      }
    }
  }
  return keys.sort()
}

describe('i18n server catalogs — translation completeness', () => {
  it('has a non-blank translation for every key in every locale', () => {
    const blank = LOCALIZED.flatMap((locale) =>
      keysWhere(locale, (value) => typeof value !== 'string' || value.trim() === '').map((key) => `${locale} ${key}`),
    )
    expect(blank, 'a blank value is a missing translation').toEqual([])
  })

  for (const locale of LOCALIZED) {
    it(`shares a value with the English baseline in ${locale} only for reviewed terms`, () => {
      expect(
        keysWhere(locale, (value, baseline) => value === baseline),
        'an extra row is an untranslated copy of the English text; a missing row is stale — drop it',
      ).toEqual([...SHARED_WITH_ENGLISH_BY_LOCALE[locale]].sort())
    })
  }

  it('keeps the English baseline free of Chinese outside reviewed examples', () => {
    expect(keysWhere(BASE_LOCALE, (value) => HAN.test(value ?? ''))).toEqual([...HAN_IN_ENGLISH].sort())
  })
})
