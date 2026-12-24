import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'
import { uiMessagesEnUS } from '@kobato/api/floor/i18n/messages/ui/en-US'
import { describe, expect, it } from 'vitest'

import {
  assertCatalogsValid,
  collectCatalogIssues,
  messageCatalogsFor,
  serverMessagesFor,
} from '../../../../../src/floor/i18n/server-catalog'

describe('i18n/server-catalog', () => {
  it('ships four locales with no ICU or key violations', () => {
    expect(collectCatalogIssues()).toEqual([])
    expect(() => assertCatalogsValid()).not.toThrow()
  })

  it('merges the English baseline under each localized UI catalog', () => {
    expect(uiMessagesFor('en-US')).toBe(uiMessagesEnUS)
    expect(Object.hasOwn(uiMessagesFor('zh-CN'), 'email.common.greeting')).toBe(false)
    expect(uiMessagesFor('zh-TW')['common.action.reload']).toBe('重新整理')
    expect(serverMessagesFor('zh-CN')['email.common.greeting']).toBe('你好，{receiver}')
  })

  it('resolves a locale to both catalogs', () => {
    const catalogs = messageCatalogsFor('zh-HK')

    expect(catalogs.locale).toBe('zh-HK')
    expect(catalogs.ui['common.action.reload']).toBe('重新載入')
    expect(catalogs.server['email.common.greeting']).toBe('你好，{receiver}')
  })
})
