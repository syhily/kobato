import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { $isAtTopOfNode } from '@kobato/document/utils/$isAtTopOfNode'
import { describe, expect, it } from 'vitest'

describe('$isAtTopOfNode', () => {
  it('returns undefined when there are no client rects', () => {
    const selection = unsafeCast<Selection>({
      anchorNode: document.createTextNode('x'),
      getRangeAt: () => ({
        cloneRange: () => ({
          getClientRects: () => [],
        }),
      }),
    })

    expect($isAtTopOfNode(selection)).toBeUndefined()
  })

  it('returns true when the range is near the top of the native element', () => {
    const root = document.createElement('div')
    root.setAttribute('data-lexical-editor', 'true')
    const paragraph = document.createElement('p')
    const text = document.createTextNode('hello')
    paragraph.appendChild(text)
    root.appendChild(paragraph)

    paragraph.getBoundingClientRect = () => new DOMRect(0, 100, 100, 20)

    const selection = unsafeCast<Selection>({
      anchorNode: text,
      getRangeAt: () => ({
        cloneRange: () => ({
          getClientRects: () => [new DOMRect(0, 100, 10, 10)],
        }),
      }),
    })

    expect($isAtTopOfNode(selection)).toBe(true)
  })

  it('returns false when the range is far from the top', () => {
    const root = document.createElement('div')
    root.setAttribute('data-lexical-editor', 'true')
    const paragraph = document.createElement('p')
    const text = document.createTextNode('hello')
    paragraph.appendChild(text)
    root.appendChild(paragraph)

    paragraph.getBoundingClientRect = () => new DOMRect(0, 100, 100, 20)

    const selection = unsafeCast<Selection>({
      anchorNode: text,
      getRangeAt: () => ({
        cloneRange: () => ({
          getClientRects: () => [new DOMRect(0, 150, 10, 10)],
        }),
      }),
    })

    expect($isAtTopOfNode(selection)).toBe(false)
  })
})
