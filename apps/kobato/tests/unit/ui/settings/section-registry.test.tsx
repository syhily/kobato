import { SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import { makeTranslator } from '@kobato/api/tests/utils/i18n'
import { renderToHtml } from '@tests/utils/render'
import { describe, expect, it } from 'vitest'

import { NAV_GROUP_LABEL_KEYS } from '@/ui/settings/display'
import { SECTION_SCREENS, sectionNavItems } from '@/ui/settings/section-registry'

const tZhCN = makeTranslator('zh-CN')
const tEnUS = makeTranslator('en-US')

describe('settings/section-registry — SECTION_SCREENS', () => {
  it('exposes exactly one row per settings section', () => {
    expect(Object.keys(SECTION_SCREENS).sort()).toEqual([...SETTINGS_SECTIONS].sort())
  })

  it('lists the sections in the order they are drawn on the settings screen', () => {
    expect(Object.keys(SECTION_SCREENS), 'the table’s key order is the settings screen order').toEqual([
      'general',
      'assets',
      'fonts',
      'content',
      'sidebar',
      'comments',
      'webmentions',
      'seo',
      'navigation',
      'socials',
      'mail',
      'newsletter',
      'cache',
      'rateLimit',
      'limits',
      'analytics',
      'observability',
      'security',
      'backup',
    ])
  })

  it('every row carries label/description message ids that resolve in every locale', () => {
    for (const screen of Object.values(SECTION_SCREENS)) {
      for (const t of [tZhCN, tEnUS]) {
        expect(t(screen.labelId).length).toBeGreaterThan(0)
        expect(t(screen.descriptionId).length).toBeGreaterThan(0)
      }
    }
  })

  it('resolves section labels per locale', () => {
    expect(tZhCN(SECTION_SCREENS.general.labelId)).toBe('基本信息')
    expect(tEnUS(SECTION_SCREENS.general.labelId)).toBe('Basic info')
    expect(tZhCN(SECTION_SCREENS.cache.descriptionId)).toBe('OG 图 / 头像 / 日历的服务端缓存')
  })

  it('every row references a known nav group', () => {
    const groups = Object.keys(NAV_GROUP_LABEL_KEYS)
    for (const screen of Object.values(SECTION_SCREENS)) {
      expect(groups).toContain(screen.group)
    }
  })

  it('every row carries an icon component that renders', () => {
    for (const screen of Object.values(SECTION_SCREENS)) {
      expect(renderToHtml(<screen.icon className="size-4" />)).toContain('<svg')
    }
  })

  it('derives nav items in the registry order with resolved labels and keywords', () => {
    const items = sectionNavItems(tZhCN)
    expect(items.map((item) => item.id)).toEqual(Object.keys(SECTION_SCREENS))
    expect(items[0]).toMatchObject({
      id: 'general',
      label: '基本信息',
      group: 'site',
      keywords: ['基本信息', tZhCN(SECTION_SCREENS.general.descriptionId), 'general'],
    })
    expect(items[0]?.icon).toBeDefined()
  })
})
