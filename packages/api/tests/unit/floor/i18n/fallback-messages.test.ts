import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'
import { FALLBACK_MESSAGE_IDS, fallbackMessages } from '@kobato/api/floor/i18n/fallback-messages'
import { describe, expect, it } from 'vitest'

const uiMessagesEnUS = uiMessagesFor('en-US')
const uiMessagesZhCN = uiMessagesFor('zh-CN')

describe('i18n/fallback-messages', () => {
  it('only names ids that exist in the English baseline', () => {
    for (const id of FALLBACK_MESSAGE_IDS) {
      expect(Object.hasOwn(uiMessagesEnUS, id)).toBe(true)
    }
    expect(Object.keys(fallbackMessages).sort()).toEqual([...FALLBACK_MESSAGE_IDS].sort())
  })

  it('stays byte-identical to the Simplified Chinese catalog', () => {
    for (const id of FALLBACK_MESSAGE_IDS) {
      expect(fallbackMessages[id]).toBe(uiMessagesZhCN[id])
    }
  })
})
