import { lexicalStateToHtml } from '@kobato/document/headless'
import { describe, expect, it } from 'vitest'

function docWithLink(url: string, text: string) {
  return {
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
              target: null,
              rel: null,
              title: null,
              direction: null,
              format: '',
              indent: 0,
              children: [{ type: 'extended-text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }],
            },
          ],
        },
      ],
    },
  }
}

describe('link URL safety parity between schema and HTML export', () => {
  it('preserves mailto and tel href values that the wire schema accepts', async () => {
    const html = await lexicalStateToHtml(JSON.stringify(docWithLink('mailto:hello@example.com', 'mail me')))
    expect(html).toContain('href="mailto:hello@example.com"')

    const telHtml = await lexicalStateToHtml(JSON.stringify(docWithLink('tel:+123456', 'call me')))
    expect(telHtml).toContain('href="tel:+123456"')
  })

  it('never emits javascript URLs into exported anchors', async () => {
    const html = await lexicalStateToHtml(JSON.stringify(docWithLink('java\tscript:alert(1)', 'bad')))
    expect(html).not.toContain('javascript:')
    expect(html).toContain('<a>')
  })
})
