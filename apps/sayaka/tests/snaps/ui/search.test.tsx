import { renderInRouter } from '@kobato/ui/tests/utils/render'
import { describe, expect, it } from 'vitest'

import { SearchBar } from '@/ui/Search'

describe('snapshot: SearchBar widget', () => {
  it('renders the sidebar search input', () => {
    const html = renderInRouter(<SearchBar />)
    expect(html).toContain('<form')
    expect(html).toContain('type="search"')
    expect(html).toContain('文章寻踪')
  })
})
