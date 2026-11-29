import { makeCommentBody } from '@kobato/api/tests/utils/catalog'
import { EMPTY_COMMENT_EDITOR_STATE } from '@kobato/base/lexical/comment-schema'
import { canonicalizeCommentBody, previewCommentContent } from '@kobato/server/domains/comments/services/canonicalize'
import { describe, expect, it } from 'vitest'

describe('security / XSS payload — canonicalizeCommentBody', () => {
  it('escapes script-like plain text in the HTML projection', async () => {
    const result = await canonicalizeCommentBody(makeCommentBody('<script>alert(1)</script>'))
    expect(result.content).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(result.content).not.toContain('<script>')
  })

  it('rejects a javascript: link as an invalid body', async () => {
    await expect(canonicalizeCommentBody("[click](javascript:alert('xss'))")).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      descriptor: { messageKey: 'comments.error.bodyInvalid' },
    })
  })

  it('keeps onerror-like text inert in the HTML projection', async () => {
    const result = await canonicalizeCommentBody(makeCommentBody('![x](y" onerror=alert(1))'))
    expect(result.content).not.toContain('onerror=alert(1))"')
    expect(result.content).not.toContain('<img')
  })
})

describe('the comment markdown dialect', () => {
  it('renders bold, a list, fenced code, and a link', async () => {
    const markdown = [
      '**bold** and `code`',
      '',
      '- one',
      '- two',
      '',
      '```ts',
      'const a = 1',
      '```',
      '',
      '[site](https://example.com)',
    ].join('\n')
    const result = await canonicalizeCommentBody(markdown)
    expect(result.content).toContain('<strong>bold</strong>')
    expect(result.content).toContain('<code>code</code>')
    expect(result.content).toContain('<ul>')
    expect(result.content).toContain('<li>')
    expect(result.content).toContain('const a = 1')
    expect(result.content).toContain('<a href="https://example.com"')
    expect(result.body).toBe(markdown)
  })

  it('autolinks a bare URL and counts it toward the three-link gate', async () => {
    const within = await canonicalizeCommentBody('see https://a.example and https://b.example and https://c.example')
    expect(within.content).toContain('<a href="https://a.example"')

    await expect(
      canonicalizeCommentBody('https://a.example https://b.example https://c.example https://d.example'),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      descriptor: { messageKey: 'comments.error.tooManyLinks' },
    })
  })

  it('answers bodyInvalid for a list nested five levels deep', async () => {
    const markdown = ['- one', '  - two', '    - three', '      - four', '        - five'].join('\n')
    await expect(canonicalizeCommentBody(markdown)).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      descriptor: { messageKey: 'comments.error.bodyInvalid' },
    })
  })

  it('treats a serialized Lexical state posted as the body as plain text', async () => {
    const legacy = JSON.stringify(EMPTY_COMMENT_EDITOR_STATE)
    const result = await canonicalizeCommentBody(legacy)
    expect(result.body).toBe(legacy)
    expect(result.content).toBe(`<p>${legacy}</p>`)
  })

  it('rejects the blank body with the empty gate', async () => {
    await expect(canonicalizeCommentBody('')).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      descriptor: { messageKey: 'comments.error.empty' },
    })
  })

  it('splits paragraphs on a blank line and keeps a single newline a line break', async () => {
    const result = await canonicalizeCommentBody('first\nsecond\n\nthird')
    expect(result.content).toBe('<p>first<br>second</p><p>third</p>')
  })
})

describe('previewCommentContent', () => {
  it('renders the same content the write would store', async () => {
    const markdown = 'preview **please**'
    const write = await canonicalizeCommentBody(markdown)
    const preview = await previewCommentContent(markdown)
    expect(preview).toBe(write.content)
  })

  it('throws the same gate errors the write would throw', async () => {
    await expect(previewCommentContent('')).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      descriptor: { messageKey: 'comments.error.empty' },
    })
    await expect(previewCommentContent('a'.repeat(10_001))).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      descriptor: { messageKey: 'comments.error.contentTooLong' },
    })
  })
})
