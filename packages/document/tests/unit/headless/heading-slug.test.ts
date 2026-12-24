import type { SerializedEditorState } from '@kobato/document/headless/index'

import { toSlug } from '@kobato/api/floor/utils/slug'
import { collectLexicalHeadings } from '@kobato/document/headless/collect'
import { createHeadingIdTracker as createHeadingSlugTracker, lexicalStateToHtml } from '@kobato/document/headless/index'
import { lexicalBodyWith, lexicalHeading } from '@kobato/document/tests/utils/lexical'
import { describe, expect, it } from 'vitest'

const HEADING_TEXTS = [
  'Hello World',
  '你好 世界',
  'Repeat',
  'Repeat',
  'repeat',
  'Foo! Bar?  baz',
  'C++ & C#',
  '   ',
  '!!!',
] as const

const TAGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h2', 'h2', 'h2'] as const

function headingState() {
  return lexicalBodyWith(HEADING_TEXTS.map((text, i) => lexicalHeading(TAGS[i]!, text)))
}

function extractHeadingIds(html: string): { depth: number; id: string }[] {
  const out: { depth: number; id: string }[] = []
  for (const match of html.matchAll(/<h([1-6]) id="([^"]*)">/g)) {
    out.push({ depth: Number(match[1]), id: match[2]! })
  }
  return out
}

function expectedIds(toSlugText: (text: string) => string): string[] {
  const track = createHeadingSlugTracker()
  return HEADING_TEXTS.map((text) => track(toSlugText(text)))
}

describe('lexical/heading-slug — save-time slugs vs inkling export ids', () => {
  it('the shared slug engine matches the export id for every heading, duplicates included', async () => {
    const html = await lexicalStateToHtml(headingState() as SerializedEditorState, {
      onError: (error) => {
        throw error
      },
    })

    const expected = expectedIds(toSlug)
    expect(extractHeadingIds(html)).toEqual(
      HEADING_TEXTS.map((text, i) => ({ depth: Number(TAGS[i]![1]), id: expected[i]! })),
    )
    expect(extractHeadingIds(html).map((heading) => heading.id)).toEqual([
      'hello-world',
      '',
      'repeat',
      'repeat-1',
      'repeat-2',
      'foo-bar-baz',
      'c-and-c',
      '-1',
      '-2',
    ])
  })

  it('collectLexicalHeadings carries exactly the exported ids of the non-empty headings', async () => {
    const html = await lexicalStateToHtml(headingState() as SerializedEditorState, {
      onError: (error) => {
        throw error
      },
    })

    const exported = new Set(extractHeadingIds(html).map((h) => h.id))

    const collected = collectLexicalHeadings(headingState())
    for (const heading of collected) {
      expect(exported.has(heading.slug), `${heading.text} → ${heading.slug}`).toBe(true)
    }

    const track = createHeadingSlugTracker()
    const expected = HEADING_TEXTS.map((text) => ({ text: text.trim(), slug: track(toSlug(text)) }))
      .filter((h) => h.text.length > 0)
      .map((h) => h.slug)
    expect(collected.map((h) => h.slug)).toEqual(expected)
  })

  it('an injected slug function reaches both the exported ids and the collected slugs', async () => {
    const romanised: Record<string, string> = { '你好 世界': 'ni hao shi jie', Repeat: 'chong fu', repeat: 'chong fu' }
    const derive = (text: string): string => toSlug(romanised[text] ?? text)

    const html = await lexicalStateToHtml(headingState() as SerializedEditorState, {
      onError: (error) => {
        throw error
      },
      toSlug: derive,
    })
    const exported = extractHeadingIds(html).map((heading) => heading.id)

    expect(exported).toEqual([
      'hello-world',
      'ni-hao-shi-jie',
      'chong-fu',
      'chong-fu-1',
      'chong-fu-2',
      'foo-bar-baz',
      'c-and-c',
      '',
      '-1',
    ])

    const collected = collectLexicalHeadings(headingState(), { toSlug: derive })
    expect(collected.map((heading) => heading.slug)).toEqual(exported.filter((id) => id !== ''))
    expect(collected[0]).toEqual({ depth: 1, text: 'Hello World', slug: 'hello-world' })
    expect(collected[1]).toEqual({ depth: 2, text: '你好 世界', slug: 'ni-hao-shi-jie' })
  })
})
