import { renderToHtml } from '@kobato/ui/tests/utils/render'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { CategoryField } from '@/ui/posts/meta/CategoryField'

const queryMocks = typedQueryMocks()

const CATEGORIES = [{ id: '1', name: '技术' }]

beforeEach(() => {
  queryMocks.query = {
    data: { categories: CATEGORIES },
    isLoading: false,
    isPending: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }
})

describe('CategoryField select value label', () => {
  it('renders the category name for a selected category id', () => {
    const html = renderToHtml(<CategoryField value="1" onChange={vi.fn()} />)
    expect(html).toContain('data-slot="select-value">技术</span>')
    expect(html).not.toContain('data-slot="select-value">1</span>')
  })

  it('renders the placeholder for an empty value', () => {
    const html = renderToHtml(<CategoryField value="" onChange={vi.fn()} />)
    expect(html).toContain('data-slot="select-value">— 无分类 —</span>')
  })

  it('renders the placeholder for an unknown category id', () => {
    const html = renderToHtml(<CategoryField value="999" onChange={vi.fn()} />)
    expect(html).toContain('data-slot="select-value">— 无分类 —</span>')
  })
})
