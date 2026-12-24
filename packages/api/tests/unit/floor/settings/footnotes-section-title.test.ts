import { describe, expect, it } from 'vitest'

import type { ContentSettings } from '../../../../src/floor/settings/types'

import {
  DEFAULT_FOOTNOTES_SECTION_TITLE,
  resolveFootnotesSectionTitle,
} from '../../../../src/floor/settings/presentation'
import { unsafeCast } from '../../../../src/floor/utils/unsafe-cast'

function content(footnotes?: { sectionTitle?: string }): ContentSettings {
  return unsafeCast<ContentSettings>({ footnotes })
}

describe('settings/footnotes-section-title', () => {
  it('exports the pre-i18n default title verbatim', () => {
    expect(DEFAULT_FOOTNOTES_SECTION_TITLE).toBe('尾声礼记')
  })

  it('falls back to the default for a missing or blank override', () => {
    expect(resolveFootnotesSectionTitle(content())).toBe(DEFAULT_FOOTNOTES_SECTION_TITLE)
    expect(resolveFootnotesSectionTitle(content({ sectionTitle: '   ' }))).toBe(DEFAULT_FOOTNOTES_SECTION_TITLE)
  })

  it('keeps a configured title', () => {
    expect(resolveFootnotesSectionTitle(content({ sectionTitle: 'Notes' }))).toBe('Notes')
  })
})
