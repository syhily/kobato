import type { AppLocale } from '@kobato/api/floor/i18n/locales'

import { SUPPORTED_LOCALES } from '@kobato/api/floor/i18n/locales'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { describe, expect, it } from 'vitest'

import type { ServerMessageId } from '../../../../../src/floor/i18n/messages/server/en-US'

import { serverMessagesEnUS } from '../../../../../src/floor/i18n/messages/server/en-US'
import { createServerTranslator, isServerMessageId } from '../../../../../src/infra/i18n'

const RELEASED_NOTIFICATION_KEYS = [
  'notification.job.failed.body',
  'notification.job.failed.title',
  'notification.backup.cacheWipeFailed.body',
  'notification.backup.cacheWipeFailed.title',
] as const

interface Case {
  key: ServerMessageId
  params?: Record<string, string | number>
  messages: Record<AppLocale, string>
}

const FAILED_TITLE = { taskKey: 'backup' }
const FAILED_BODY_WITH_ERROR = { taskKey: 'backup', hasError: 'yes', error: 'disk full' }
const FAILED_BODY_WITHOUT_ERROR = { taskKey: 'backup', hasError: 'no', error: '' }

const CASES: Case[] = [
  {
    key: 'notification.job.failed.title',
    params: FAILED_TITLE,
    messages: {
      'en-US': 'Background task failed: backup',
      'zh-CN': '后台任务失败：backup',
      'zh-TW': '後台任務失敗：backup',
      'zh-HK': '後台任務失敗：backup',
    },
  },
  {
    key: 'notification.job.failed.body',
    params: FAILED_BODY_WITH_ERROR,
    messages: {
      'en-US': 'Task backup failed on its most recent run: disk full Open the Tasks page for details.',
      'zh-CN': '任务「backup」最近一次执行失败：disk full请到「任务」页面查看详情。',
      'zh-TW': '任務「backup」最近一次執行失敗：disk full請到「任務」頁面檢視詳情。',
      'zh-HK': '任務「backup」最近一次執行失敗：disk full請到「任務」頁面檢視詳情。',
    },
  },
  {
    key: 'notification.job.failed.body',
    params: FAILED_BODY_WITHOUT_ERROR,
    messages: {
      'en-US': 'Task backup failed on its most recent run. Open the Tasks page for details.',
      'zh-CN': '任务「backup」最近一次执行失败。请到「任务」页面查看详情。',
      'zh-TW': '任務「backup」最近一次執行失敗。請到「任務」頁面檢視詳情。',
      'zh-HK': '任務「backup」最近一次執行失敗。請到「任務」頁面檢視詳情。',
    },
  },
  {
    key: 'notification.backup.cacheWipeFailed.title',
    messages: {
      'en-US': 'Restored content is live, but cache cleanup failed',
      'zh-CN': '恢复已生效，但缓存清理失败',
      'zh-TW': '還原已生效，但快取清理失敗',
      'zh-HK': '還原已生效，但快取清理失敗',
    },
  },
  {
    key: 'notification.backup.cacheWipeFailed.body',
    messages: {
      'en-US':
        'The restore has completed and the restored content is already in effect. Some revision-free cache entries may still be served until their normal TTL expires. Check the server log for details.',
      'zh-CN':
        '恢复已完成，恢复的内容已经生效。部分无修订的缓存条目可能仍会被使用，直到正常 TTL 到期后自愈。请查看服务器日志了解详情。',
      'zh-TW':
        '還原已完成，還原的內容已經生效。部分無修訂的快取項目可能仍會被使用，直到正常 TTL 到期後自癒。請查看伺服器日誌了解詳情。',
      'zh-HK':
        '還原已完成，還原的內容已經生效。部分無修訂的快取項目可能仍會被使用，直到正常 TTL 到期後自動恢復。請查看伺服器日誌了解詳情。',
    },
  },
]

describe('server notification messages — four locales', () => {
  it('keeps the released key set append-only', () => {
    const catalogKeys = unsafeCast<ServerMessageId[]>(Object.keys(serverMessagesEnUS)).filter((key) =>
      key.startsWith('notification.'),
    )
    expect(catalogKeys).toEqual(expect.arrayContaining([...RELEASED_NOTIFICATION_KEYS]))
    for (const key of RELEASED_NOTIFICATION_KEYS) {
      expect(isServerMessageId(key)).toBe(true)
    }
  })

  it.each(CASES)('$key resolves in every locale', ({ key, params, messages }) => {
    for (const locale of SUPPORTED_LOCALES) {
      expect(createServerTranslator(locale).format(key, params)).toBe(messages[locale])
    }
  })

  it.each(CASES)('$key keeps an English fallback with no Han characters', ({ key, params }) => {
    expect(createServerTranslator('en-US').format(key, params)).not.toMatch(/[\u3400-\u4DBF\u4E00-\u9FFF]/)
  })
})
