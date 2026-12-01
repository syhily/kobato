import { describe, expect, it } from 'vitest'

// @vitest-environment happy-dom
import { commentBodyPlainText } from '@/ui/design/lib/comment-body-helpers'

describe('comment/comment-body-helpers', () => {
  it('keeps plain text as is', () => {
    expect(commentBodyPlainText('hello world')).toBe('hello world')
  })

  it('strips the inline format markers', () => {
    expect(commentBodyPlainText('**bold** *italic* ~~strike~~ `code`')).toBe('bold italic strike code')
  })

  it('strips the sub and sup markers', () => {
    expect(commentBodyPlainText('H~2~O and x^2^')).toBe('H2O and x2')
  })

  it('keeps the link text and drops the url', () => {
    expect(commentBodyPlainText('see [the docs](https://example.com/docs) for details')).toBe(
      'see the docs for details',
    )
  })

  it('keeps bare urls untouched', () => {
    expect(commentBodyPlainText('https://example.com works')).toBe('https://example.com works')
  })

  it('degrades an image marker the way the server does', () => {
    expect(commentBodyPlainText('![alt](https://example.com/a.png)')).toBe('!alt')
  })

  it('strips the quote prefix', () => {
    expect(commentBodyPlainText('> quoted\nplain')).toBe('quoted\nplain')
  })

  it('strips unordered and ordered list markers', () => {
    expect(commentBodyPlainText('- first\n- second\n1. third\n2. fourth')).toBe('first\nsecond\nthird\nfourth')
  })

  it('drops the fence lines and keeps the code', () => {
    expect(commentBodyPlainText('```ts\nconst x = 1\n```')).toBe('const x = 1')
  })

  it('keeps markers inside a fence literal', () => {
    expect(commentBodyPlainText('```\n**not bold**\n```')).toBe('**not bold**')
  })

  it('decodes numeric entities', () => {
    expect(commentBodyPlainText('&#60;tag&#62; and &lt;other&gt;')).toBe('<tag> and <other>')
  })

  it('is blank for an empty body', () => {
    expect(commentBodyPlainText('')).toBe('')
  })

  it('is blank for markers-only formatting text', () => {
    expect(commentBodyPlainText('** **')).toBe('')
  })

  it('keeps unmatched markers literal', () => {
    expect(commentBodyPlainText('a ** stray')).toBe('a ** stray')
  })
})
