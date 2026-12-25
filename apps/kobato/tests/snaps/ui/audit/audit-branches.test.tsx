// @vitest-environment happy-dom
import type { AuditLogActorDto, AuditLogItemDto } from '@kobato/api/contracts/admin/audit'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { renderInRouter, stableHtml } from '@tests/utils/render'
import { MemoryRouter } from 'react-router'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AuditLogFilterFieldKey } from '@/ui/audit/filter-fields'
import type { ActiveFilter } from '@/ui/design/components/filter-bar/filter-pills-reducer'

import { AuditLogView } from '@/ui/audit/AuditLogView'

const mocks = typedQueryMocks()

let filters: ActiveFilter<AuditLogFilterFieldKey>[] = []

let dispatch = vi.fn()

mocks.filters = filters

mocks.dispatch = dispatch

mocks.infinite = {
  data: undefined,
  isLoading: false,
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

mocks.query = {
  data: undefined,
  isLoading: false,
  isPending: false,
  isFetching: false,
  isError: false,
  error: null,
  refetch: vi.fn(),
}

mocks.mutation = {
  mutate: vi.fn(),
  mutateAsync: vi.fn(),
  isPending: false,
  isError: false,
  isSuccess: false,
  error: null,
}

const { FilterPillBar } = await import('@/ui/design/components/filter-bar/FilterPillBar')
const listPageMod = await import('@/ui/design/lib/use-list-page')
const adminListMod = await import('@/ui/design/lib/use-admin-infinite-list')
vi.spyOn(listPageMod, 'useListPage').mockImplementation((options: Parameters<typeof listPageMod.useListPage>[0]) => {
  const { codec, source } = options
  const query = codec.toQuery(filters)
  const list = adminListMod.useAdminInfiniteList({
    namespace: source.namespace,
    pageSize: source.pageSize,
    buildInput: (offset) => source.buildInput(offset, query),
    selectRows: source.selectRows,
    noun: source.noun,
  })
  const bar = {
    fields: codec.fields,
    filters,
    search: {},
    onAddFilter: vi.fn(),
    onRemoveFilter: vi.fn(),
    onClearFilters: vi.fn(),
  }
  return testFixture<ReturnType<typeof listPageMod.useListPage>>({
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

const ACTORS: AuditLogActorDto[] = [
  { actorId: 'user-1', actorName: '雨帆', email: 'admin@example.com' },
  { actorId: 'user-2', actorName: '访客甲', email: 'guest@example.com' },
]

let rowIdCounter = 0
function makeRow(overrides: Partial<AuditLogItemDto> = {}): AuditLogItemDto {
  rowIdCounter += 1
  return {
    id: String(rowIdCounter),
    action: 'login',
    actorId: 'user-1',
    actorName: '雨帆',
    actorRole: 'admin',
    resourceType: 'session',
    resourceId: null,
    details: null,
    detailsHtml: null,
    ipAddressMasked: '203.0.113.*',
    userAgentMasked: null,
    createdAt: '2024-01-15T02:30:00.000Z',
    ...overrides,
  }
}

function setList(items: AuditLogItemDto[], hasMore = false, total = items.length): void {
  mocks.infinite = {
    ...mocks.infinite,
    data: { pages: [{ items, total, hasMore }] },
    isLoading: false,
    error: null,
    hasNextPage: hasMore,
    isPending: false,
    isFetching: false,
    isError: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }
}

describe('snapshot: AuditLogView branches', () => {
  beforeEach(() => {
    filters = []
    dispatch = vi.fn()
    mocks.filters = filters
    mocks.dispatch = dispatch
    mocks.infinite = {
      data: undefined,
      isLoading: false,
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
    mocks.query = {
      data: ACTORS,
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    mocks.mutation = {
      mutate: vi.fn(),
      mutateAsync: vi.fn(),
      isPending: false,
      isError: false,
      isSuccess: false,
      error: null,
    }
  })

  it('renders populated log rows via the rows.map callback', () => {
    setList([
      makeRow({ action: 'login', actorName: '雨帆', resourceType: 'session' }),
      makeRow({ action: 'post_published', actorName: '访客甲', resourceType: 'post', resourceId: '128' }),
    ])

    const html = stableHtml(renderInRouter(<AuditLogView retentionDays={90} />, '/admin/security/audit-log'))

    expect(html).toContain('登录')
    expect(html).toContain('雨帆')
    expect(html).toContain('会话')
    expect(html).toContain('文章发布')
    expect(html).toContain('访客甲')
    expect(html).toContain('文章')
    expect(html).toContain('已加载全部审计日志')
  })

  it('renders the active-filter pills (multi-type) and relocates the filter bar below the header', () => {
    filters = [
      { field: 'action', value: 'login', label: '登录' },
      { field: 'resourceType', value: 'post', label: '文章' },
      { field: 'ip', value: '203.0.113', label: 'IP' },
    ]
    mocks.filters = filters
    setList([makeRow()])

    const html = stableHtml(renderInRouter(<AuditLogView retentionDays={90} />, '/admin/security/audit-log'))

    expect(html).toContain('操作类型')
    expect(html).toContain('资源类型')
    expect(html).toContain('IP')
    expect(html).toContain('登录')
    expect(html).toContain('文章')
    expect(html).toContain('添加筛选')
    expect(html).toContain('清除')
    expect(html).toContain('雨帆')
  })

  it('renders the export button and export-pending label branch', () => {
    mocks.mutation = {
      mutate: vi.fn(),
      mutateAsync: vi.fn(),
      isPending: true,
      isError: false,
      isSuccess: false,
      error: null,
    }
    setList([])

    const html = stableHtml(renderInRouter(<AuditLogView retentionDays={90} />, '/admin/security/audit-log'))

    expect(html).toContain('导出中…')
    expect(html).toContain('disabled')
  })

  it('renders the error slot with the retry hint and wires the retry button to the list reset', () => {
    mocks.queryClient = {
      invalidateQueries: vi.fn(),
      setQueryData: vi.fn(),
      removeQueries: vi.fn(),
      resetQueries: vi.fn(),
      cancelQueries: vi.fn(),
    }
    mocks.infinite = {
      ...mocks.infinite,
      data: undefined,
      isLoading: false,
      error: { name: 'LoadError', message: '' },
      isPending: false,
      isFetching: false,
      isError: false,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
      hasNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    }

    render(
      wrapWithI18n(
        <MemoryRouter initialEntries={['/admin/security/audit-log']}>
          <AuditLogView retentionDays={90} />
        </MemoryRouter>,
      ),
    )

    expect(screen.getByText('加载失败')).toBeTruthy()
    expect(screen.getByText('请稍后重试')).not.toBeNull()
    expect(mocks.queryClient.resetQueries).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(mocks.queryClient.resetQueries).toHaveBeenCalled()
    expect(screen.queryByText('暂无审计日志记录')).toBeNull()

    cleanup()
    mocks.infinite = {
      ...mocks.infinite,
      error: { name: 'LoadError', message: 'boom' },
    }
    render(
      wrapWithI18n(
        <MemoryRouter initialEntries={['/admin/security/audit-log']}>
          <AuditLogView retentionDays={90} />
        </MemoryRouter>,
      ),
    )
    expect(screen.getByText('加载失败')).toBeTruthy()
    expect(screen.getByText('boom')).toBeTruthy()
    expect(screen.queryByText('请稍后重试')).toBeNull()
  })
})
