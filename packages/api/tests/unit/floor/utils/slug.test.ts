import { describe, expect, it } from 'vitest'

import { SLUG_MAX, SLUG_PATTERN, slugShapeSchema, toSlug } from '../../../../src/floor/utils/slug'

const MIXED_INPUTS = [
  'Heading 1',
  'Text with emphasis',
  'State-of-the-art',
  'a.b.c',
  'node.js v20',
  'C++ & C#',
  '2024 Summary!',
  'ＡＢＣ １２３',
  'x²+y²=z²',
  '™ 编程',
]

describe('toSlug', () => {
  it('lower-cases and joins words with dashes', () => {
    expect(toSlug('Hello World')).toBe('hello-world')
    expect(toSlug('  foo   bar  ')).toBe('foo-bar')
    expect(toSlug('a\tb\nc')).toBe('a-b-c')
  })

  it('treats source hyphens as word separators', () => {
    expect(toSlug('Type-Safe APIs')).toBe('type-safe-apis')
    expect(toSlug('--foo--bar--')).toBe('foo-bar')
    expect(toSlug('-lead')).toBe('lead')
    expect(toSlug('trail-')).toBe('trail')
  })

  it('transliterates through slugify', () => {
    expect(toSlug('Café Über')).toBe('cafe-uber')
    expect(toSlug('£5')).toBe('pound5')
    expect(toSlug('Привет')).toBe('privet')
    expect(toSlug('Héader Two')).toBe('header-two')
    expect(toSlug('C++ & C#')).toBe('c-and-c')
  })

  it('drops what it cannot transliterate', () => {
    expect(toSlug('你好 世界')).toBe('')
    expect(toSlug('こんにちは')).toBe('')
    expect(toSlug('!!!')).toBe('')
    expect(toSlug('   ')).toBe('')
    expect(toSlug('Programming 你好')).toBe('programming')
  })

  it('is empty or matches SLUG_PATTERN for mixed input', () => {
    for (const sample of MIXED_INPUTS) {
      const slug = toSlug(sample)
      expect(slug === '' || SLUG_PATTERN.test(slug), `${sample} → ${slug}`).toBe(true)
    }
  })
})

describe('slugShapeSchema', () => {
  it('accepts every non-empty slug the engine derives and trims first', () => {
    for (const sample of MIXED_INPUTS) {
      const slug = toSlug(sample)
      expect(slugShapeSchema.safeParse(slug).success, `${sample} → ${slug}`).toBe(slug !== '')
    }
    expect(slugShapeSchema.parse('  hello-world  ')).toBe('hello-world')
  })

  it('rejects anything outside the slug grammar', () => {
    for (const bad of [
      'Hello',
      'hello world',
      'hello_world',
      'hello.b',
      '-lead',
      'trail-',
      'double--dash',
      'a'.repeat(SLUG_MAX + 1),
      '',
    ]) {
      expect(slugShapeSchema.safeParse(bad).success, bad).toBe(false)
    }
    expect(slugShapeSchema.safeParse('a'.repeat(SLUG_MAX)).success).toBe(true)
  })
})
