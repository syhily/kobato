import { kobatoInklingLabelsEnUS } from '@kobato/api/floor/i18n/inkling-labels/en-US'
import '@kobato/inkling/register-card-decorate-adapter'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { DEFAULT_LABELS, type InklingLabels } from '@kobato/inkling/labels/inkling-labels'
import { describe, expect, it } from 'vitest'

const EN_LABELS = kobatoInklingLabelsEnUS as Record<string, string>

const HOST_MENU_KEYS = [
  'menu.host.solution.label',
  'menu.host.solution.desc',
  'menu.host.two-column.label',
  'menu.host.two-column.desc',
  'menu.host.music-player.label',
  'menu.host.music-player.desc',
] as const

describe('i18n/inkling-labels — built-in parity', () => {
  it('keeps every built-in English value byte-identical to Inkling DEFAULT_LABELS', () => {
    for (const key of Object.keys(kobatoInklingLabelsEnUS)) {
      if ((HOST_MENU_KEYS as readonly string[]).includes(key)) {
        continue
      }
      expect(EN_LABELS[key]).toBe(DEFAULT_LABELS[unsafeCast<keyof InklingLabels>(key)])
    }
  })
})
