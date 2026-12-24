import { SLUG_MAX, SLUG_PATTERN } from '@kobato/api/floor/utils/slug'
import { describe, expect, it } from 'vitest'

import { deriveSlug } from '../../../../../src/infra/slug/derive'

describe('deriveSlug', () => {
  it('romanises Han text to lowercase pinyin syllables joined by `-`', () => {
    expect(deriveSlug('编程')).toBe('bian-cheng')
    expect(deriveSlug('张三')).toBe('zhang-san')
  })

  it('keeps ASCII inputs verbatim (lowercased + kebab-cased)', () => {
    expect(deriveSlug('react')).toBe('react')
    expect(deriveSlug('React Router')).toBe('react-router')
    expect(deriveSlug('Hello, World!')).toBe('hello-world')
  })

  it('mixes Han + ASCII with a single dash separator', () => {
    expect(deriveSlug('Web 开发')).toBe('web-kai-fa')
    expect(deriveSlug('架构 v2')).toBe('jia-gou-v2')
  })

  it('collapses consecutive separators and strips leading / trailing dashes', () => {
    expect(deriveSlug('  hello   world  ')).toBe('hello-world')
    expect(deriveSlug('--foo--bar--')).toBe('foo-bar')
    expect(deriveSlug('a.b.c')).toBe('abc')
    expect(deriveSlug('node.js v20')).toBe('nodejs-v20')
  })

  it('keeps hyphenated words apart instead of gluing them', () => {
    expect(deriveSlug('Type-Safe APIs')).toBe('type-safe-apis')
    expect(deriveSlug('Co-op 与 Open-Source')).toBe('co-op-yu-open-source')
    expect(deriveSlug('2024-年终总结')).toBe('2024-nian-zhong-zong-jie')
  })

  it('transliterates the scripts and symbols slugify knows', () => {
    expect(deriveSlug('Привет')).toBe('privet')
    expect(deriveSlug('Café Über 条目')).toBe('cafe-uber-tiao-mu')
    expect(deriveSlug('£5 & 100% 折扣')).toBe('pound5-and-100percent-zhe-kou')
  })

  it('drops the letters and digits slugify cannot transliterate', () => {
    expect(deriveSlug('こんにちは 世界')).toBe('shi-jie')
    expect(deriveSlug('ＡＢＣ１２３ 全角')).toBe('quan-jiao')
    expect(deriveSlug('x²+y²=z²')).toBe('xyz')
  })

  it('returns an empty string when the input has no slug-eligible characters', () => {
    expect(deriveSlug('💯')).toBe('')
    expect(deriveSlug('!!!')).toBe('')
    expect(deriveSlug('   ')).toBe('')
    expect(deriveSlug('한국어 제목')).toBe('')
  })

  it('produces stateless output (no cross-call dedup)', () => {
    expect(deriveSlug('react')).toBe('react')
    expect(deriveSlug('react')).toBe('react')
  })

  it('every non-empty output satisfies SLUG_PATTERN and stays within SLUG_MAX', () => {
    const samples = [
      '编程',
      '张三',
      'react',
      'React Router',
      'Web 开发',
      '架构 v2',
      'Hello, World!',
      'Type-Safe APIs',
      'Привет',
      'Café Über 条目',
      '£5 & 100% 折扣',
      'こんにちは 世界',
      'ＡＢＣ１２３ 全角',
      '日本語のタイトル',
    ]
    for (const sample of samples) {
      const slug = deriveSlug(sample)
      expect(slug.length).toBeGreaterThan(0)
      expect(slug.length).toBeLessThanOrEqual(SLUG_MAX)
      expect(SLUG_PATTERN.test(slug)).toBe(true)
    }
  })
})
