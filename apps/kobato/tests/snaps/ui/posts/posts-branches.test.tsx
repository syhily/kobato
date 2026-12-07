import type { AdminPostDto } from '@kobato/api/contracts/admin/posts'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { makeAdminPost } from '@kobato/api/tests/utils/catalog'
import { tZhCN } from '@kobato/api/tests/utils/i18n'
import { type InfiniteMockSlot, type QueryMockSlot, typedQueryMocks } from '@tests/utils/query-mocks'
import { renderInRouter, stableHtml } from '@tests/utils/render'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ActiveFilter } from '@/ui/design/components/filter-bar/filter-pills-reducer'
import type { PostFilterFieldKey } from '@/ui/posts/filter-fields'

import { PostsView } from '@/ui/posts/PostsView'

const mocks = typedQueryMocks<{ posts: AdminPostDto[]; total: number; hasMore: boolean }>()

let filters: ActiveFilter<PostFilterFieldKey>[] = []

let dispatch = vi.fn()

let sources = {
  categories: unsafeCast<{ id: string; name: string }[]>([]),
  tags: unsafeCast<string[]>([]),
  authors: unsafeCast<{ id: string; name: string }[]>([]),
}

mocks.filters = filters

mocks.dispatch = dispatch

mocks.sources = sources

mocks.infinite = {
  data: undefined,
  isLoading: true,
  isPending: false,
  isFetching: false,
  isError: false,
  isFetchingNextPage: false,
  isFetchNextPageError: false,
  error: null,
  hasNextPage: false,
  fetchNextPage: vi.fn(),
  refetch: vi.fn(),
} satisfies InfiniteMockSlot<{ posts: AdminPostDto[]; total: number; hasMore: boolean }>

mocks.query = {
  data: null,
  isLoading: false,
  isPending: false,
  isFetching: false,
  isError: false,
  error: null,
  refetch: vi.fn(),
} satisfies QueryMockSlot

const { FilterPillBar } = await import('@/ui/design/components/filter-bar/FilterPillBar')
const { buildPostFilterFields } = await import('@/ui/posts/filter-fields')
const listPageMod = await import('@/ui/design/lib/use-list-page')
const adminListMod = await import('@/ui/design/lib/use-admin-infinite-list')
vi.spyOn(listPageMod, 'useListPage').mockImplementation((options: Parameters<typeof listPageMod.useListPage>[0]) => {
  const { fields, codec, source } = options
  const query = codec.toQuery(filters, fields)
  const list = adminListMod.useAdminInfiniteList({
    namespace: source.namespace,
    pageSize: source.pageSize,
    buildInput: (offset) => source.buildInput(offset, query),
    selectRows: source.selectRows,
    noun: source.noun,
  })
  const bar = {
    fields: buildPostFilterFields(sources, tZhCN),
    filters,
    search: {},
    onAddFilter: vi.fn(),
    onRemoveFilter: vi.fn(),
    onClearFilters: vi.fn(),
  }
  return unsafeCast<ReturnType<typeof listPageMod.useListPage>>({
    pills: {
      filters,
      hasFilters: filters.length > 0,
      dispatch,
      text: () => ({ op: 'contains', value: '' }),
      dateSingle: () => null,
      dateRange: () => null,
      bar,
    },
    query,
    headerFilters: { bar: <FilterPillBar {...bar} />, expanded: filters.length > 0 },
    list,
  })
})

afterAll(() => {
  vi.restoreAllMocks()
})

function makePost(overrides: Partial<AdminPostDto> = {}): AdminPostDto {
  return makeAdminPost({
    title: '示例文章',
    category: 'tech',
    tags: ['react'],
    ...overrides,
  })
}

function setList(posts: AdminPostDto[], total = posts.length): void {
  mocks.infinite.data = { pages: [{ posts, total, hasMore: false }] }
  mocks.infinite.isLoading = false
  mocks.infinite.error = null
}

function resetQueries(): void {
  mocks.infinite.data = undefined
  mocks.infinite.isLoading = true
  mocks.infinite.error = null
  mocks.infinite.hasNextPage = false
  mocks.infinite.isFetchingNextPage = false
  mocks.query.data = null
  mocks.query.isPending = false
  mocks.query.isFetching = false
}

describe('snapshot: PostsView branches', () => {
  beforeEach(() => {
    filters = []
    dispatch = vi.fn()
    sources = { categories: [], tags: [], authors: [] }
    mocks.filters = filters
    mocks.dispatch = dispatch
    mocks.sources = sources
    resetQueries()
  })

  it('renders the skeleton when the list query is pending and there are no rows', () => {
    const html = stableHtml(renderInRouter(<PostsView />, '/admin/posts'))
    expect(html).toContain('文章管理')
    expect(html).toContain('新建文章')
    expect(html).toContain('animate-pulse')
  })

  it('renders the empty-state branch once the list resolves without rows', () => {
    setList([])
    const html = stableHtml(renderInRouter(<PostsView />, '/admin/posts'))
    expect(html).toContain('未找到文章')
    expect(html).toContain('新建文章')
  })

  it('renders populated rows via the map callback and the end-of-list sentinel', () => {
    const a = makePost({ id: '1000001', title: ' populated-row-title ' })
    const b = makePost({ id: '1000002', title: '另一篇文章' })
    setList([a, b], 2)
    const html = stableHtml(renderInRouter(<PostsView />, '/admin/posts'))
    expect(html).toContain('已加载全部文章')
    expect(html).toContain('另一篇文章')
  })

  it('still renders the chrome when the list query errors (toast path)', () => {
    mocks.infinite.isLoading = false
    mocks.infinite.error = new Error('boom')
    mocks.infinite.data = undefined
    const html = stableHtml(renderInRouter(<PostsView />, '/admin/posts'))
    expect(html).toContain('文章管理')
    expect(html).toContain('未找到文章')
  })

  it('renders the bare 筛选 trigger and the sort select when no filters are active', () => {
    setList([])
    const html = stableHtml(renderInRouter(<PostsView />, '/admin/posts'))
    expect(html).toContain('筛选')
    expect(html).not.toContain('添加筛选')
    expect(html).toContain('最新发布')
  })

  it.each([
    ['published', '已发布'],
    ['draft', '草稿'],
    ['unlisted', '不列出'],
    ['deleted', '已删除'],
  ] as const)('renders the status pill labelled %s for the %s value', (value, label) => {
    setList([])
    filters = [{ field: 'status', value, label }]
    mocks.filters = filters
    const html = stableHtml(renderInRouter(<PostsView />, '/admin/posts'))
    expect(html).toContain('状态')
    expect(html).toContain(label)
    expect(html).toContain('添加筛选')
    expect(html).toContain('清除')
  })

  it('renders the category pill with the resolved option label', () => {
    setList([])
    sources.categories = [{ id: 'c-1', name: '前端' }]
    filters = [{ field: 'category', value: 'c-1', label: '前端' }]
    mocks.filters = filters
    const html = stableHtml(renderInRouter(<PostsView />, '/admin/posts'))
    expect(html).toContain('分类')
    expect(html).toContain('前端')
  })

  it('renders the tag pill', () => {
    setList([])
    sources.tags = ['react']
    filters = [{ field: 'tag', value: 'react', label: 'react' }]
    mocks.filters = filters
    const html = stableHtml(renderInRouter(<PostsView />, '/admin/posts'))
    expect(html).toContain('标签')
    expect(html).toContain('react')
  })

  it('renders the author pill with the resolved option label', () => {
    setList([])
    sources.authors = [{ id: 'u-1', name: '雨帆' }]
    filters = [{ field: 'author', value: 'u-1', label: '雨帆' }]
    mocks.filters = filters
    const html = stableHtml(renderInRouter(<PostsView />, '/admin/posts'))
    expect(html).toContain('作者')
    expect(html).toContain('雨帆')
  })
})
