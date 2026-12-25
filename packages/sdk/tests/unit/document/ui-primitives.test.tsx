import { Button } from '@kobato/sdk/document/ui/button'
import { Input } from '@kobato/sdk/document/ui/input'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

describe('document ui primitives contract', () => {
  it('keeps Button relatively positioned so absolute icon children anchor to the button', () => {
    for (const size of ['default', 'icon', 'icon-sm', 'icon-xs', 'icon-lg'] as const) {
      const html = renderToStaticMarkup(<Button size={size}>icon</Button>)
      expect(html, `size=${size}`).toContain('relative')
    }
  })

  it('gives outline Button a visible border and no default transparent border override', () => {
    const outline = renderToStaticMarkup(<Button variant="outline">ok</Button>)
    expect(outline).toContain('border-input')
    expect(outline).not.toContain('border-transparent')

    const solid = renderToStaticMarkup(<Button variant="default">ok</Button>)
    expect(solid).not.toContain('border-transparent')
  })

  it('keeps small Input mobile font size at 16px to prevent iOS focus zoom', () => {
    for (const size of ['xs', 'sm', 'default'] as const) {
      const html = renderToStaticMarkup(<Input size={size} />)
      const classes = /class="([^"]*)"/.exec(html)?.[1]?.split(/\s+/) ?? []
      expect(classes, `size=${size}`).toContain('text-base')
      expect(classes, `size=${size}`).not.toContain('text-xs')
      expect(classes, `size=${size}`).not.toContain('text-sm')
    }
  })
})
