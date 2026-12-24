import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { CommentContentHtml } from '../../../src/document/CommentContentHtml'

describe('document/CommentContentHtml', () => {
  it('sanitizes comment HTML and applies the body variant by default', () => {
    const html = renderToStaticMarkup(<CommentContentHtml content="<p>ok</p><script>alert(1)</script>" />)
    expect(html).not.toContain('<script>')
    expect(html).toContain(
      'class="comment-content typeset typeset-comment wrap-break-word whitespace-normal leading-copy"',
    )
    expect(html).toContain('<p>ok</p>')
  })

  it('renders plain variant with only the caller className', () => {
    const html = renderToStaticMarkup(<CommentContentHtml content="<p>x</p>" variant="plain" className="mt-2" />)
    expect(html).toBe('<div class="mt-2"><p>x</p></div>')
  })
})
