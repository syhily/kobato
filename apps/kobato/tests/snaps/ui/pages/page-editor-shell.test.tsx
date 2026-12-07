import type { AdminPageDto } from '@kobato/api/contracts/admin/pages'
import type { AdminUserDto } from '@kobato/api/contracts/admin/users'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { makeAdminPage } from '@kobato/api/tests/utils/catalog'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { renderInRouter, stableHtml } from '@tests/utils/render'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ActiveFilter } from '@/ui/design/components/filter-bar/filter-pills-reducer'
import type { PageFilterFieldKey } from '@/ui/pages/filter-fields'

import { PagesView } from '@/ui/pages/PagesView'

const queryMocks = typedQueryMocks()

queryMocks.infinite = {
  data: unsafeCast<{ pages: { pages: AdminPageDto[]; total: number; hasMore: boolean }[] } | undefined>(undefined),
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

queryMocks.query = {
  data: null,
  isPending: false,
  error: null,
  isLoading: false,
  isFetching: false,
  isError: false,
  refetch: vi.fn(),
}

let filters: ActiveFilter<PageFilterFieldKey>[] = []

let dispatch = vi.fn()

queryMocks.filters = filters

queryMocks.dispatch = dispatch

const { FilterPillBar } = await import('@/ui/design/components/filter-bar/FilterPillBar')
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
    fields: options.fields,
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

const aboutPage: Partial<AdminPageDto> = {
  id: '1000001',
  slug: 'about',
  title: '关于',
  summary: '关于本站。',
  cover: '/images/pages/about.jpg',
  commentsEnabled: false,
  authorId: '1',
  authorName: '雨帆',
  commentPublicId: '',
}

function makeAdminUser(overrides: Partial<AdminUserDto> = {}): AdminUserDto {
  return unsafeCast<AdminUserDto>({
    id: '1',
    name: '雨帆',
    email: 'syhily@gmail.com',
    role: 'admin',
    website: 'https://example.com',
    avatar: '/images/avatar/1.png',
    bio: '',
    createdAt: '2024-01-01T00:00:00.000Z',
    lastSignedInAt: null,
    postCount: 0,
    pageCount: 0,
    ...overrides,
  })
}

function renderView() {
  return stableHtml(renderInRouter(<PagesView />, '/admin/pages'))
}

describe('snapshot: PagesView', () => {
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
    queryMocks.query = {
      data: { users: [makeAdminUser()], total: 1 },
      isPending: false,
      error: null,
      isLoading: false,
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    }
    filters = []
    dispatch = vi.fn()
    queryMocks.filters = filters
    queryMocks.dispatch = dispatch
  })

  it('renders the header chrome (title, filter bar, new-page link) regardless of query state', () => {
    const html = renderView()
    expect(html).toContain('页面管理')
    expect(html).toContain('新建页面')
    expect(html).toContain('href="/editor/page/new"')
    expect(html).toContain('筛选')
    expect(html).not.toContain('添加筛选')
  })

  it('renders the list skeleton while the initial query is pending', () => {
    const html = renderView()
    expect(html).toContain('页面管理')
    expect(html).toContain('skeleton')
    expect(html).not.toContain('未找到页面')
  })

  it('renders the empty state when the list resolves with zero rows', () => {
    queryMocks.infinite = {
      ...queryMocks.infinite,
      isLoading: false,
      data: { pages: [{ pages: [], total: 0, hasMore: false }] },
      isPending: false,
      isFetching: false,
      isError: false,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
      hasNextPage: false,
      error: null,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    }
    const html = renderView()
    expect(html).toContain('页面管理')
    expect(html).toContain('未找到页面')
    expect(html).not.toContain('skeleton')
  })

  it('renders populated rows and the end-of-list sentinel', () => {
    queryMocks.infinite = {
      ...queryMocks.infinite,
      isLoading: false,
      data: { pages: [{ pages: [makeAdminPage({ ...aboutPage })], total: 1, hasMore: false }] },
      isPending: false,
      isFetching: false,
      isError: false,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
      hasNextPage: false,
      error: null,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    }
    const html = renderView()
    expect(html).toContain('关于')
    expect(html).toContain('已加载全部页面')
  })

  it('renders the author pill with the label resolved from the seeded author list', () => {
    queryMocks.query = {
      data: { users: [makeAdminUser({ name: '雨帆' })], total: 1 },
      isPending: false,
      error: null,
      isLoading: false,
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    }
    filters = [{ field: 'author', value: '1', label: '雨帆' }]
    queryMocks.filters = filters
    const html = renderView()
    expect(html).toContain('作者')
    expect(html).toContain('雨帆')
    expect(html).toContain('添加筛选')
    expect(html).toContain('清除')
  })

  it('renders a status pill labelled for the draft value', () => {
    filters = [{ field: 'status', value: 'draft', label: '草稿' }]
    queryMocks.filters = filters
    const html = renderView()
    expect(html).toContain('状态')
    expect(html).toContain('草稿')
  })
})
