import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { isSafeMediaUrl, isSafeUrl, sanitizeUrl } from '@kobato/api/floor/sanitize/url-policy'
import { describe, expect, it } from 'vitest'

describe('sanitize/url-policy', () => {
  describe('isSafeUrl (navigation)', () => {
    it('allows http(s), mailto, tel, relative paths, anchors, and protocol-relative URLs', () => {
      for (const url of [
        'https://example.com',
        'http://localhost:3000',
        'mailto:a@b.com',
        'tel:+123456',
        '/posts/1',
        '#section',
        '//cdn.example.com/x.js',
        'relative/path',
      ]) {
        expect(isSafeUrl(url), url).toBe(true)
      }
    })

    it('rejects javascript, data, vbscript, and ftp protocols', () => {
      for (const url of [
        'javascript:alert(1)',
        'data:text/html,<script>',
        'vbscript:msgbox(1)',
        'ftp://example.com/f',
      ]) {
        expect(isSafeUrl(url), url).toBe(false)
      }
    })

    it('rejects control-character smuggling and whitespace-only values', () => {
      for (const url of [
        'java\tscript:alert(1)',
        'java\nscript:alert(1)',
        'java\rscript:alert(1)',
        'java\u0000script:alert(1)',
        'ht\ttps://example.com',
        '',
        '   ',
        '\t\n',
      ]) {
        expect(isSafeUrl(url), url).toBe(false)
      }
      expect(isSafeUrl(null)).toBe(false)
      expect(isSafeUrl(undefined)).toBe(false)
    })

    it('is the exact policy used by the link schema refinement', () => {
      const wrap = (url: string) => ({
        root: {
          type: 'root',
          version: 1,
          direction: 'ltr',
          format: '',
          indent: 0,
          children: [
            {
              type: 'paragraph',
              version: 1,
              direction: 'ltr',
              format: '',
              indent: 0,
              children: [
                {
                  type: 'link',
                  version: 1,
                  url,
                  direction: null,
                  format: '',
                  indent: 0,
                  children: [],
                },
              ],
            },
          ],
        },
      })
      for (const url of [
        'https://a.example',
        'mailto:a@b.com',
        'tel:+123',
        '/about',
        'javascript:alert(1)',
        'java\tscript:alert(1)',
      ]) {
        expect(lexicalEditorStateSchema.safeParse(wrap(url)).success, url).toBe(isSafeUrl(url))
      }
    })
  })

  describe('isSafeMediaUrl', () => {
    it('allows http(s), relative paths, blob, and raster data images', () => {
      for (const url of [
        'http://example.com/video.mp4',
        '/content/images/x.png',
        'blob:https://example.com/1234',
        'data:image/png;base64,abc',
        'data:audio/mpeg;base64,AAAA',
        'data:video/mp4;base64,AAAA',
      ]) {
        expect(isSafeMediaUrl(url), url).toBe(true)
      }
    })

    it('rejects active content, svg data payloads, mailto, and unsafe schemes', () => {
      for (const url of [
        'data:text/html,<script>alert(1)</script>',
        'data:image/svg+xml;base64,PHN2Zz4=',
        'data:audio/svg+xml;base64,PHN2Zz4=',
        'data:text/javascript;base64,YWxlcnQoMSk=',
        'javascript:alert(1)',
        'mailto:a@b.com',
        '',
        '   ',
      ]) {
        expect(isSafeMediaUrl(url), url).toBe(false)
      }
    })
  })

  describe('sanitizeUrl', () => {
    it('returns safe URLs trimmed and falls back for dangerous values', () => {
      expect(sanitizeUrl('https://example.com/x?y=1')).toBe('https://example.com/x?y=1')
      expect(sanitizeUrl('  /post/1  ')).toBe('/post/1')
      expect(sanitizeUrl('javascript:alert(1)')).toBe('#')
      expect(sanitizeUrl('java\tscript:alert(1)')).toBe('#')
      expect(sanitizeUrl('', 'about:blank')).toBe('about:blank')
    })
  })
})
