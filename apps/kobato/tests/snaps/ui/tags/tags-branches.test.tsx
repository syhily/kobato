import type { AdminTagDto } from '@kobato/api/contracts/admin/tags'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { renderInRouter, stableHtml } from '@kobato/ui/tests/utils/render'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TagsView } from '@/ui/tags/TagsView'

const queryMocks = typedQueryMocks()

queryMocks.mutation = {
  mutate: vi.fn(),
  isPending: false,
  mutateAsync: vi.fn(),
  isError: false,
  isSuccess: false,
  error: null,
}

queryMocks.infinite = {
  data: unsafeCast<{ pages: { tags: AdminTagDto[]; total: number; hasMore: boolean }[] } | undefined>(undefined),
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

queryMocks.queryClient = {
  invalidateQueries: vi.fn(),
  setQueryData: vi.fn(),
  removeQueries: vi.fn(),
  cancelQueries: vi.fn(),
}

vi.mock('@kobato/ui/lib/use-debounced-search', () => ({
  useDebouncedSearch: () => [debouncedSearch.value, debouncedSearch.setInput],
}))

vi.mock('@kobato/ui/components/dialog', () => import('@tests/utils/dialog'))

const debouncedSearch = vi.hoisted(() => ({
  value: '',
  setInput: vi.fn(),
}))

function makeTag(overrides: Partial<AdminTagDto> = {}): AdminTagDto {
  return {
    id: 'tag-1',
    name: 'react',
    slug: 'react',
    ogImage: '',
    postCount: 3,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-02T00:00:00.000Z',
    ...overrides,
  }
}

function setList(tags: AdminTagDto[], total = tags.length): void {
  queryMocks.infinite = {
    ...queryMocks.infinite,
    data: { pages: [{ tags, total, hasMore: false }] },
    isLoading: false,
    error: null,
    isPending: false,
    isFetching: false,
    isError: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    hasNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }
}

describe('snapshot: TagsView branches', () => {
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
    debouncedSearch.value = ''
    debouncedSearch.setInput = vi.fn()
  })

  it('renders populated rows via the rows.map callback', () => {
    const a = makeTag({ id: 'tag-1', name: 'react', slug: 'react', postCount: 5 })
    const b = makeTag({ id: 'tag-2', name: 'vite', slug: 'vite', postCount: 2 })
    setList([a, b])
    const html = stableHtml(renderInRouter(<TagsView />, '/admin/taxonomy/tags'))
    expect(html).toContain('react')
    expect(html).toContain('vite')
    expect(html).toContain('5 篇')
    expect(html).toContain('2 篇')
    expect(html).toContain('编辑标签 react')
    expect(html).toContain('删除标签 vite')
    expect(html).toContain('已加载全部标签')
  })

  it('renders the empty-state branch once the list resolves without rows', () => {
    setList([])
    const html = stableHtml(renderInRouter(<TagsView />, '/admin/taxonomy/tags'))
    expect(html).toContain('未找到标签')
  })

  it('still renders the chrome when the list query errors (toast path)', () => {
    queryMocks.infinite = {
      ...queryMocks.infinite,
      isLoading: false,
      error: new Error('network down'),
      data: undefined,
      isPending: false,
      isFetching: false,
      isError: false,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
      hasNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    }
    const html = stableHtml(renderInRouter(<TagsView />, '/admin/taxonomy/tags'))
    expect(html).toContain('标签管理')
    expect(html).toContain('未找到标签')
  })

  it('reflects the active search term in the search input value', () => {
    debouncedSearch.value = '关键'
    setList([])
    const html = stableHtml(renderInRouter(<TagsView />, '/admin/taxonomy/tags'))
    expect(html).toContain('value="关键"')
    expect(html).toContain('搜索标签')
  })
})
