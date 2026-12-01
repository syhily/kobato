import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { getDOMRangeRect } from '@kobato/inkling/tests/utils/get-dom-range-rect'
import { describe, expect, it } from 'vitest'

describe('getDOMRangeRect', () => {
  it('returns the bounding client rect from the range', () => {
    const rect = new DOMRect(1, 2, 3, 4)
    const range = unsafeCast<Range>({ getBoundingClientRect: () => rect })
    const selection = unsafeCast<Selection>({ anchorNode: document.createTextNode('x'), getRangeAt: () => range })
    const root = document.createElement('div')

    expect(getDOMRangeRect(selection, root)).toBe(rect)
  })

  it('uses the deepest firstElementChild when anchor is the root element', () => {
    const root = document.createElement('div')
    const outer = document.createElement('section')
    const inner = document.createElement('span')
    const rect = new DOMRect(5, 6, 7, 8)

    inner.getBoundingClientRect = () => rect
    outer.appendChild(inner)
    root.appendChild(outer)

    const range = unsafeCast<Range>({})
    const selection = unsafeCast<Selection>({ anchorNode: root, getRangeAt: () => range })

    expect(getDOMRangeRect(selection, root)).toBe(rect)
  })
})
