import { describe, expect, it } from 'vitest'

import { FALLBACK_MESSAGE_IDS, fallbackMessages } from '../../../../src/floor/i18n/fallback-messages'
import { uiMessagesEnUS } from '../../../../src/floor/i18n/messages/ui/en-US'
import { uiMessagesZhCN } from '../../../../src/floor/i18n/messages/ui/zh-CN'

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
