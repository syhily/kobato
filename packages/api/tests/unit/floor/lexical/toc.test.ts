import { describe, expect, it } from 'vitest'

import type { MarkdownHeading } from '../../../../src/floor/lexical/headings'

import { generateToC } from '../../../../src/floor/lexical/toc'

function heading(depth: number, slug: string): MarkdownHeading {
  return { depth, slug, text: slug }
}

describe('lexical/toc', () => {
  it('nests a deeper heading under the previous shallower one', () => {
    const toc = generateToC([heading(2, 'a'), heading(3, 'b'), heading(4, 'c'), heading(3, 'd')], {
      minHeadingLevel: 2,
      maxHeadingLevel: 4,
    })
    expect(toc).toEqual([
      {
        depth: 2,
        slug: 'a',
        text: 'a',
        children: [
          {
            depth: 3,
            slug: 'b',
            text: 'b',
            children: [{ depth: 4, slug: 'c', text: 'c', children: [] }],
          },
          { depth: 3, slug: 'd', text: 'd', children: [] },
        ],
      },
    ])
  })

  it('starts a new sibling on an equal-or-shallower heading', () => {
    const toc = generateToC([heading(2, 'a'), heading(3, 'b'), heading(2, 'c'), heading(2, 'd')], {
      minHeadingLevel: 2,
      maxHeadingLevel: 6,
    })
    expect(toc.map((item) => item.slug)).toEqual(['a', 'c', 'd'])
    expect(toc[0]!.children.map((item) => item.slug)).toEqual(['b'])
    expect(toc[1]!.children).toEqual([])
  })

  it('filters by the heading-level bounds before nesting', () => {
    const toc = generateToC([heading(1, 'skip'), heading(2, 'a'), heading(5, 'deep'), heading(3, 'b')], {
      minHeadingLevel: 2,
      maxHeadingLevel: 4,
    })
    expect(toc).toEqual([
      {
        depth: 2,
        slug: 'a',
        text: 'a',
        children: [{ depth: 3, slug: 'b', text: 'b', children: [] }],
      },
    ])
  })

  it('returns an empty tree when the options are disabled', () => {
    expect(generateToC([heading(2, 'a')], false)).toEqual([])
  })

  it('returns an empty tree for no headings', () => {
    expect(generateToC([], { minHeadingLevel: 2, maxHeadingLevel: 4 })).toEqual([])
  })

  it('carries the heading fields and an empty child list on every leaf', () => {
    const toc = generateToC([heading(2, 'a'), heading(2, 'b')], { minHeadingLevel: 2, maxHeadingLevel: 4 })
    for (const item of toc) {
      expect(Object.keys(item).sort()).toEqual(['children', 'depth', 'slug', 'text'])
      expect(typeof item.depth).toBe('number')
      expect(typeof item.slug).toBe('string')
      expect(typeof item.text).toBe('string')
      expect(item.children).toEqual([])
    }
  })
})
