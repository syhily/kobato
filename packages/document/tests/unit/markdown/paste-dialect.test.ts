import { pasteDialect } from '@kobato/document/markdown/paste-dialect'
import { describe, expect, it } from 'vitest'

describe('Paste dialect markdown-it engine', function () {
  describe('latest', function () {
    it('derives header ids through the shared slug engine', function () {
      const markdown = `\n# Header One\n\n## Héader Two\n`
      const result = pasteDialect.render(markdown, { inklingVersion: '4.0' })
      expect(result).toMatch(/<h1 id="header-one">/)
      expect(result).toMatch(/<h2 id="header-two">/)
    })

    it('deduplicates heading ids', function () {
      const result = pasteDialect.render('# Hello\n# Hello', { inklingVersion: '4.0' })
      expect(result).toMatch(/<h1 id="hello">/)
      expect(result).toMatch(/<h1 id="hello-1">/)
    })

    it('does not leak heading dedup state across pasteDialect.render() calls', function () {
      const first = pasteDialect.render('# Hello', { inklingVersion: '4.0' })
      const second = pasteDialect.render('# Hello', { inklingVersion: '4.0' })
      expect(first).toMatch(/<h1 id="hello">/)
      expect(second).toMatch(/<h1 id="hello">/)

      const firstLegacy = pasteDialect.render('# Hello', { inklingVersion: '3.0' })
      const secondLegacy = pasteDialect.render('# Hello', { inklingVersion: '3.0' })
      expect(firstLegacy).toMatch(/<h1 id="hello">/)
      expect(secondLegacy).toMatch(/<h1 id="hello">/)
    })

    it('takes the slug function per render, not per cached renderer', function () {
      expect(pasteDialect.render('# 你好', { inklingVersion: '4.0' })).toMatch(/<h1 id="">/)
      expect(pasteDialect.render('# 你好', { inklingVersion: '4.0', toSlug: () => 'ni-hao' })).toMatch(
        /<h1 id="ni-hao">/,
      )
      expect(pasteDialect.render('# 你好', { inklingVersion: '4.0' })).toMatch(/<h1 id="">/)
      expect(pasteDialect.render('# 你好', { inklingVersion: '3.0', toSlug: () => 'ni-hao' })).toMatch(
        /<h1 id="ni-hao">/,
      )
    })

    it('outputs `loading="lazy"` on images', function () {
      const markdown = `![](https://mysite.com/content/images/lazy.png)`
      const result = pasteDialect.render(markdown, { inklingVersion: '4.0' })
      expect(result).toContain('loading="lazy"')
    })
  })

  describe('<4.x', function () {
    it('outputs `loading="lazy"` on images', function () {
      const markdown = `![](https://mysite.com/content/images/lazy.png)`
      const result = pasteDialect.render(markdown, { inklingVersion: '3.0' })
      expect(result).toContain('loading="lazy"')
    })

    it('derives the same header ids as the latest dialect', function () {
      const markdown = `\n# Header One\n\n## Héader Two\n`
      const result = pasteDialect.render(markdown, { inklingVersion: '3.0' })
      expect(result).toMatch(/<h1 id="header-one">/)
      expect(result).toMatch(/<h2 id="header-two">/)
    })
  })
})
