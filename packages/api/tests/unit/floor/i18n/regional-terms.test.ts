import { describe, expect, it } from 'vitest'

import { kobatoInklingLabelsEnUS } from '../../../../src/floor/i18n/inkling-labels/en-US'
import { kobatoInklingLabelsZhCN } from '../../../../src/floor/i18n/inkling-labels/zh-CN'
import { kobatoInklingLabelsZhHK } from '../../../../src/floor/i18n/inkling-labels/zh-HK'
import { kobatoInklingLabelsZhTW } from '../../../../src/floor/i18n/inkling-labels/zh-TW'
import { uiMessagesEnUS } from '../../../../src/floor/i18n/messages/ui/en-US'
import { uiMessagesZhCN } from '../../../../src/floor/i18n/messages/ui/zh-CN'
import { uiMessagesZhHK } from '../../../../src/floor/i18n/messages/ui/zh-HK'
import { uiMessagesZhTW } from '../../../../src/floor/i18n/messages/ui/zh-TW'

const UI: Record<string, Record<string, string>> = {
  'en-US': uiMessagesEnUS,
  'zh-CN': uiMessagesZhCN,
  'zh-HK': uiMessagesZhHK,
  'zh-TW': uiMessagesZhTW,
}

const INKLING: Record<string, Record<string, string>> = {
  'en-US': kobatoInklingLabelsEnUS,
  'zh-CN': kobatoInklingLabelsZhCN,
  'zh-HK': kobatoInklingLabelsZhHK,
  'zh-TW': kobatoInklingLabelsZhTW,
}

type Locale = 'zh-CN' | 'zh-HK' | 'zh-TW'

type RegionalPins = Record<string, Record<Locale, string>>

const REGIONAL_PINS: RegionalPins = {
  'common.action.reload': { 'zh-CN': '刷新', 'zh-HK': '重新載入', 'zh-TW': '重新整理' },
  'public.comments.email': { 'zh-CN': '邮箱', 'zh-HK': '電郵', 'zh-TW': '電子郵件' },
  'public.comments.submit': { 'zh-CN': '发表评论', 'zh-HK': '發表評論', 'zh-TW': '發表留言' },
  'public.comments.title': { 'zh-CN': '评论', 'zh-HK': '留言', 'zh-TW': '留言' },
  'public.like.like': { 'zh-CN': '点赞', 'zh-HK': '讚好', 'zh-TW': '按讚' },
  'admin.comments.title': { 'zh-CN': '评论管理', 'zh-HK': '留言管理', 'zh-TW': '評論管理' },
  'admin.categories.form.namePlaceholder': {
    'zh-CN': '例：编程',
    'zh-HK': '例：編程',
    'zh-TW': '例：程式設計',
  },
  'admin.dashboard.greeting.morning': {
    'zh-CN': '早上好，新的一天开始啦',
    'zh-HK': '早晨，新嘅一日開始喇',
    'zh-TW': '早安，新的一天開始啦',
  },
  'notifications.compose.noUsers': {
    'zh-CN': '没有匹配的用户',
    'zh-HK': '沒有相符嘅使用者',
    'zh-TW': '沒有相符的使用者',
  },
  'admin.settings.backup.restore.networkError': {
    'zh-CN': '网络错误，上传失败',
    'zh-HK': '網絡錯誤，上傳失敗',
    'zh-TW': '網路錯誤，上傳失敗',
  },
}

const INKLING_PINS: RegionalPins = {
  'toolbar.bold': { 'zh-CN': '加粗', 'zh-HK': '粗體', 'zh-TW': '粗體' },
  'menu.codeblock.label': { 'zh-CN': '代码块', 'zh-HK': '程式碼區塊', 'zh-TW': '程式碼區塊' },
  'menu.header.label': { 'zh-CN': '页头', 'zh-HK': '頁首', 'zh-TW': '頁首' },
}

describe('i18n regional terminology', () => {
  it('pins the agreed HK/TW decisions in the UI catalogs', () => {
    for (const [key, expected] of Object.entries(REGIONAL_PINS)) {
      expect(UI['en-US'][key], `en-US ${key}`).toBeTypeOf('string')
      for (const locale of ['zh-CN', 'zh-HK', 'zh-TW'] as const) {
        expect(UI[locale][key], `${locale} ${key}`).toBe(expected[locale])
      }
    }
  })

  it('pins the shared Inkling editor terms', () => {
    for (const [key, expected] of Object.entries(INKLING_PINS)) {
      expect(INKLING['en-US'][key], `en-US ${key}`).toBeTypeOf('string')
      for (const locale of ['zh-CN', 'zh-HK', 'zh-TW'] as const) {
        expect(INKLING[locale][key], `${locale} ${key}`).toBe(expected[locale])
      }
    }
  })

  it('allows identical HK/TW wording where no regional difference is needed', () => {
    expect(UI['zh-HK']['public.comments.title']).toBe(UI['zh-TW']['public.comments.title'])
    expect(INKLING['zh-HK']['toolbar.bold']).toBe(INKLING['zh-TW']['toolbar.bold'])
  })
})
