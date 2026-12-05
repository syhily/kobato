import { makeTranslator } from '@kobato/api/tests/utils/i18n'
import { describe, expect, it } from 'vitest'

import { NAV_GROUP_LABEL_KEYS } from '@/ui/settings/display'

const tZhCN = makeTranslator('zh-CN')
const tEnUS = makeTranslator('en-US')

describe('settings/display — NAV_GROUP_LABEL_KEYS', () => {
  it('covers all four groups and resolves through the catalogs', () => {
    expect(tZhCN(NAV_GROUP_LABEL_KEYS.site)).toBe('站点')
    expect(tZhCN(NAV_GROUP_LABEL_KEYS.content)).toBe('内容与展示')
    expect(tZhCN(NAV_GROUP_LABEL_KEYS.service)).toBe('服务集成')
    expect(tZhCN(NAV_GROUP_LABEL_KEYS.system)).toBe('系统运维')
    expect(tEnUS(NAV_GROUP_LABEL_KEYS.site)).toBe('Site')
    expect(tEnUS(NAV_GROUP_LABEL_KEYS.system)).toBe('System operations')
  })
})
