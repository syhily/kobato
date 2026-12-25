import type { AdminTagDto } from '@kobato/api/contracts/admin/tags'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { renderInRouter, renderToHtml, stableHtml } from '@tests/utils/render'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { EditTagDialog } from '@/ui/tags/EditTagDialog'
import { TagsView } from '@/ui/tags/TagsView'

const queryMocks = typedQueryMocks()

queryMocks.infinite = {
  data: testFixture<{ pages: { tags: AdminTagDto[]; total: number; hasMore: boolean }[] } | undefined>(undefined),
  isLoading: true,
  error: null,
  hasNextPage: false,
  isFetchingNextPage: false,
  fetchNextPage: vi.fn(),
  isPending: false,
  isFetching: false,
  isError: false,
  isFetchNextPageError: false,
  refetch: vi.fn(),
}

describe('snapshot: TagsView', () => {
  beforeEach(() => {
    queryMocks.infinite = {
      data: undefined,
      isLoading: true,
      error: null,
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
      isPending: false,
      isFetching: false,
      isError: false,
      isFetchNextPageError: false,
      refetch: vi.fn(),
    }
    queryMocks.mutation = {
      mutate: vi.fn(),
      mutateAsync: vi.fn(),
      isPending: false,
      isError: false,
      isSuccess: false,
      error: null,
    }
  })

  it('renders the header, search box, new-tag button and table chrome while loading', () => {
    const html = stableHtml(renderInRouter(<TagsView />, '/admin/taxonomy/tags'))
    expect(html).toContain('标签管理')
    expect(html).toContain('搜索名称或 slug')
    expect(html).toContain('新增标签')
    expect(html).toContain('名称')
    expect(html).toContain('Slug')
    expect(html).toContain('skeleton')
  })
})

describe('snapshot: EditTagDialog', () => {
  it('renders nothing while closed (friend === undefined)', () => {
    const html = stableHtml(
      renderToHtml(<EditTagDialog tag={undefined} onClose={() => undefined} onSaved={() => undefined} />),
    )
    expect(html).toBe('')
  })
})
