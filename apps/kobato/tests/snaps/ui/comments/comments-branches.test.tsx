import type { AdminCommentWire as AdminComment } from '@kobato/api/contracts/admin/comments'

import { makeAdminComment } from '@kobato/api/tests/utils/catalog'
import { makeCommentsPage } from '@tests/utils/admin-list-fixture'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { renderInRouter, stableHtml } from '@tests/utils/render'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { CommentsView } from '@/ui/comments/CommentsView'

const queryMocks = typedQueryMocks()

queryMocks.query = {
  data: null,
  isPending: false,
  isLoading: false,
  isFetching: false,
  error: null,
  refetch: vi.fn(),
  isError: false,
}

queryMocks.mutation = {
  mutate: vi.fn(),
  mutateAsync: vi.fn(),
  isPending: false,
  isError: false,
  isSuccess: false,
  error: null,
}

queryMocks.infinite = {
  data: { pages: [] },
  isLoading: false,
  isFetching: false,
  isFetchingNextPage: false,
  hasNextPage: false,
  error: null,
  fetchNextPage: vi.fn(),
  isPending: false,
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

afterAll(() => {
  vi.restoreAllMocks()
})

function setComments(comments: AdminComment[], total = comments.length, hasMore = false): void {
  queryMocks.infinite = {
    ...queryMocks.infinite,
    data: { pages: [makeCommentsPage(comments, total, hasMore)] },
    isLoading: false,
    isPending: false,
    isFetching: false,
    isError: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    hasNextPage: hasMore,
    error: null,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }
}

function renderComments(search = '') {
  return stableHtml(
    renderInRouter(<CommentsView currentUserName="Alice" currentUserEmail="a@b.com" />, `/admin/comments${search}`),
  )
}

describe('snapshot: CommentsView render branches', () => {
  beforeEach(() => {
    setComments([])
    queryMocks.query = {
      data: null,
      isPending: false,
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
      isError: false,
    }
  })

  it('runs the page search-items map branch when searchPages resolves with pages', () => {
    queryMocks.query = {
      ...queryMocks.query,
      data: {
        pages: [
          { key: 'post-1', title: 'Hello World' },
          { key: 'post-2', title: 'Second Post' },
        ],
        authors: [],
      },
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    setComments([makeAdminComment({ id: '1', name: 'Alice', pageTitle: 'Hello World' })])
    const html = renderComments()
    expect(html).toContain('Alice')
    expect(html).toContain('Hello World')
    expect(html).toContain('已加载全部评论')
  })

  it('runs the author search-items map branch when searchAuthors resolves with authors', () => {
    queryMocks.query = {
      ...queryMocks.query,
      data: {
        pages: [],
        authors: [
          { id: 'u1', name: 'Carol' },
          { id: 'u2', name: 'Dave' },
        ],
      },
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    setComments([makeAdminComment({ id: '2', name: 'Carol' })])
    const html = renderComments()
    expect(html).toContain('Carol')
    expect(html).toContain('已加载全部评论')
  })

  it('runs the page items pinning branch when the active page filter is not in fetched items', () => {
    queryMocks.query = {
      ...queryMocks.query,
      data: {
        pages: [{ key: 'post-2', title: 'Other Post' }],
        authors: [],
      },
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    setComments([makeAdminComment({ id: '3', name: 'Eve' })])
    const html = renderComments('?pageKey=post-1')
    expect(html).toContain('文章')
    expect(html).toContain('Eve')
    expect(html).toContain('清除')
  })

  it('runs the author items pinning branch when the active author filter is not in fetched items', () => {
    queryMocks.query = {
      ...queryMocks.query,
      data: {
        pages: [],
        authors: [{ id: 'u2', name: 'Fetched Author' }],
      },
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    setComments([makeAdminComment({ id: '4', name: 'Frank' })])
    const html = renderComments('?userId=u-missing')
    expect(html).toContain('评论人')
    expect(html).toContain('Frank')
    expect(html).toContain('清除')
  })

  it('renders the parentLookup map branch when a row references a parent in the list', () => {
    const parent = makeAdminComment({ id: '100', name: 'Carol' })
    const child = makeAdminComment({
      id: '101',
      rid: 100,
      rootId: '100',
      name: 'Dave',
    })
    setComments([parent, child])
    const html = renderComments()
    expect(html).toContain('Carol')
    expect(html).toContain('Dave')
    expect(html).toContain('回复')
  })

  it('renders the active-filter body slot instead of the header slot when filters are active', () => {
    const html = renderComments('?status=pending')
    expect(html).toContain('评论管理')
  })
})
