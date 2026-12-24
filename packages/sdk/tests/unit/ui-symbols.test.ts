import { describe, expect, it } from 'vitest'

import { UI_SYMBOLS } from '../../src/ui-symbols'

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
