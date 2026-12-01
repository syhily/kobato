import type { AdminUserDto } from '@kobato/api/contracts/admin/users'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { makeAdminUser } from '@kobato/api/tests/utils/catalog'
import { renderInRouter, stableHtml } from '@kobato/ui/tests/utils/render'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { UsersFilters } from '@/ui/users/use-users-filters'

import { UsersView } from '@/ui/users/UsersView'

const controller = vi.hoisted((): { filters: UsersFilters } => ({
  filters: {
    q: '',
    role: 'all',
    sortBy: 'recent',
    pageSize: 20,
    includeDeleted: false,
  },
}))

vi.mock('@/ui/users/use-users-filters', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/ui/users/use-users-filters')>()
  return {
    ...actual,
    useUsersFilters: () => ({
      filters: controller.filters,
      setQ: vi.fn(),
      setRole: vi.fn(),
      setSortBy: vi.fn(),
      setPageSize: vi.fn(),
      setIncludeDeleted: vi.fn(),
    }),
  }
})

const queryMocks = typedQueryMocks()

queryMocks.infinite = {
  data: unsafeCast<{ pages: { users: AdminUserDto[]; total: number; hasMore: boolean }[] } | undefined>(undefined),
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

vi.mock('@kobato/ui/lib/use-debounced-search', () => ({
  useDebouncedSearch: () => [debouncedSearch.value, debouncedSearch.setInput],
}))

const debouncedSearch = vi.hoisted(() => ({ value: '', setInput: vi.fn() }))

vi.stubGlobal(
  'IntersectionObserver',
  class {
    observe() {
      return undefined
    }
    unobserve() {
      return undefined
    }
    disconnect() {
      return undefined
    }
  },
)

function setFilters(overrides: Partial<UsersFilters> = {}): void {
  controller.filters = { ...controller.filters, ...overrides }
}

function setList(users: AdminUserDto[], total = users.length): void {
  queryMocks.infinite.data = { pages: [{ users, total, hasMore: false }] }
  queryMocks.infinite.isLoading = false
  queryMocks.infinite.error = null
}

function renderUsers(): string {
  return stableHtml(renderInRouter(<UsersView />, '/admin/security/users'))
}

describe('snapshot: UsersView branches', () => {
  beforeEach(() => {
    controller.filters = {
      q: '',
      role: 'all',
      sortBy: 'recent',
      pageSize: 20,
      includeDeleted: false,
    }
    queryMocks.infinite.data = undefined
    queryMocks.infinite.isLoading = true
    queryMocks.infinite.error = null
    queryMocks.infinite.hasNextPage = false
    queryMocks.infinite.isFetchingNextPage = false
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
    const a = makeAdminUser({ id: 'user-1', name: 'Alice', role: 'admin' })
    const b = makeAdminUser({
      id: 'user-2',
      name: 'Bob',
      role: 'visitor',
      isMuted: true,
    })
    setList([a, b], 2)

    const html = renderUsers()
    expect(html).toContain('用户管理')
    expect(html).toContain('Alice')
    expect(html).toContain('Bob')
    expect(html).toContain('管理员')
    expect(html).toContain('访客')
    expect(html).toContain('已禁言')
    expect(html).toContain('/admin/security/users/user-1')
    expect(html).toContain('已加载全部用户')
  })

  it('renders the empty-state branch once the list resolves without rows', () => {
    setList([])
    const html = renderUsers()
    expect(html).toContain('用户管理')
    expect(html).toContain('未找到用户')
    expect(html).not.toContain('已加载全部用户')
  })

  it('renders the loading skeleton while the first page is pending', () => {
    const html = renderUsers()
    expect(html).toContain('用户管理')
    expect(html).toContain('skeleton')
    expect(html).not.toContain('未找到用户')
  })

  it('still renders the chrome when the list query errors (toast path)', () => {
    queryMocks.infinite.isLoading = false
    queryMocks.infinite.error = new Error('lookup failed')
    queryMocks.infinite.data = undefined
    const html = renderUsers()
    expect(html).toContain('用户管理')
    expect(html).toContain('未找到用户')
  })

  it('reflects the active search term in the search input value', () => {
    debouncedSearch.value = '关键词'
    setList([])
    const html = renderUsers()
    expect(html).toContain('value="关键词"')
    expect(html).toContain('搜索用户名或邮箱')
  })

  it('renders the row without the end-of-list copy when hasNextPage is true', () => {
    const a = makeAdminUser({ id: 'user-3', name: 'Carol' })
    setList([a], 50)
    queryMocks.infinite.hasNextPage = true
    const html = renderUsers()
    expect(html).toContain('Carol')
    expect(html).not.toContain('已加载全部用户')
  })

  it('marks the toolbar filter button active when a role filter is applied', () => {
    setFilters({ role: 'admin', includeDeleted: true })
    setList([])
    const html = renderUsers()
    expect(html).toContain('筛选')
    expect(html).toContain('border-foreground/30')
    expect(html).toContain('bg-secondary')
  })
})
