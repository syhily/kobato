import { UI_SYMBOLS } from '@kobato/sdk/ui-symbols'
import { describe, expect, it } from 'vitest'

describe('sdk/ui-symbols', () => {
  it('is exactly the language-neutral glyph table the editor and the workspace render', () => {
    expect(UI_SYMBOLS).toEqual({
      dimensionSeparator: '×',
      remove: '×',
      revisionPrefix: 'R',
      keyCmd: '⌘',
      keyCtrl: 'Ctrl',
      keyControl: '⌃',
      keyAlt: 'Alt',
      keyOption: '⌥',
      searchShortcutKey: 'K',
    })
  })
})
