import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { BrandLogo } from '../../../src/document/BrandLogo'

describe('document/BrandLogo', () => {
  it('renders the light and dark logo pair, the dark copy aria-hidden', () => {
    const html = renderToStaticMarkup(<BrandLogo alt="Blog logo" />)

    expect(html).toContain('src="/logo-large.svg"')
    expect(html).toContain('src="/logo-large-dark.svg"')
    expect(html).toContain('class="block select-none dark:hidden"')
    expect(html).toContain('class="hidden select-none dark:block"')
    expect(html).toContain('alt="Blog logo"')
    expect(html).toContain('aria-hidden')
  })

  it('sizes from fill and fit, and merges the caller className into both copies', () => {
    const fill = renderToStaticMarkup(<BrandLogo alt="" fill />)
    expect(fill).toContain('class="block select-none dark:hidden size-full"')
    expect(fill).toContain('class="hidden select-none dark:block size-full"')

    const height = renderToStaticMarkup(<BrandLogo alt="" fit="height" />)
    expect(height).toContain('class="block select-none dark:hidden h-full w-auto"')

    const nav = renderToStaticMarkup(<BrandLogo alt="" fit="nav" />)
    expect(nav).toContain('class="block select-none dark:hidden max-h-9 md:max-h-10"')

    const named = renderToStaticMarkup(<BrandLogo alt="" fit="height" className="opacity-75" />)
    expect(named).toContain('class="block select-none dark:hidden h-full w-auto opacity-75"')
    expect(named).toContain('class="hidden select-none dark:block h-full w-auto opacity-75"')
  })
})
