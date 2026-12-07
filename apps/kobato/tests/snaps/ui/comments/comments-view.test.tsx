import type { AdminCommentWire as AdminComment } from '@kobato/api/contracts/admin/comments'

import { makeAdminComment } from '@kobato/api/tests/utils/catalog'
import { makeCommentsPage } from '@tests/utils/admin-list-fixture'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { renderInRouter, stableHtml } from '@tests/utils/render'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CommentActions } from '@/ui/comments/use-comments-controller'

import { AdminCommentRow } from '@/ui/comments/AdminCommentRow'
import { CommentsView } from '@/ui/comments/CommentsView'
import { EditUserDialog } from '@/ui/comments/EditUserDialog'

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

const noop = () => undefined

const rowActions: CommentActions = {
  approve: noop,
  remove: noop,
  approveDeletion: noop,
  rejectDeletion: noop,
  edit: noop,
  reply: noop,
  editUser: noop,
  filterByPage: noop,
  filterByAuthor: noop,
  isApproving: () => false,
  isRemoving: () => false,
  isResolvingDeletion: () => false,
}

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

const rowProps = {
  parentLookup: new Map<string, AdminComment>(),
  actions: rowActions,
}

describe('snapshot: CommentsView', () => {
  beforeEach(() => {
    setComments([])
  })

  it('renders the data-loaded branch with comment rows and filter chrome', () => {
    setComments([
      makeAdminComment({
        id: '1',
        name: 'Alice',
        pageTitle: 'Hello World',
        pagePermalink: '/posts/hello',
        badgeName: '站长',
        badgeColor: '#007a82',
        badgeTextColor: '#ffffff',
      }),
      makeAdminComment({
        id: '2',
        name: 'Bob',
        isPending: true,
        pageTitle: 'Second Post',
        pagePermalink: '/posts/second',
      }),
    ])
    const html = stableHtml(
      renderInRouter(<CommentsView currentUserName="Alice" currentUserEmail="a@b.com" />, '/admin/comments'),
    )
    expect(html).toContain('评论管理')
    expect(html).toContain('Alice')
    expect(html).toContain('已审核')
    expect(html).toContain('Bob')
    expect(html).toContain('待审核')
    expect(html).toContain('Hello World')
    expect(html).toContain('Second Post')
    expect(html).toContain('站长')
    expect(html).toContain('已加载全部评论')
    expect(html).toContain('全部')
  })

  it('renders the row when hasMore is true', () => {
    setComments([makeAdminComment({ id: '9', name: 'Solo' })], 20, true)
    const html = stableHtml(
      renderInRouter(<CommentsView currentUserName="Alice" currentUserEmail="a@b.com" />, '/admin/comments'),
    )
    expect(html).toContain('Solo')
    expect(html).not.toContain('已加载全部评论')
  })
})

describe('snapshot: AdminCommentRow', () => {
  it('renders an approved comment with author, body and actions', () => {
    const comment = makeAdminComment({
      name: 'Alice',
      pageTitle: 'Hello World',
      pagePermalink: '/posts/hello',
      badgeName: '站长',
      badgeColor: '#007a82',
      badgeTextColor: '#ffffff',
    })
    const html = stableHtml(renderInRouter(<AdminCommentRow comment={comment} {...rowProps} />))
    expect(html).toContain('data-slot="admin-comment-row"')
    expect(html).toContain('Alice')
    expect(html).toContain('Comment body')
    expect(html).toContain('已审核')
    expect(html).toContain('站长')
    expect(html).toContain('编辑评论')
    expect(html).toContain('编辑用户')
    expect(html).toContain('查看文章')
    expect(html).toContain('Hello World')
    expect(html).toContain('A')
  })

  it('renders a pending comment with an approve affordance', () => {
    const comment = makeAdminComment({ isPending: true })
    const html = stableHtml(renderInRouter(<AdminCommentRow comment={comment} {...rowProps} />))
    expect(html).toContain('待审核')
    expect(html).toContain('aria-label="通过评论"')
  })

  it('renders a delete-requested comment with accept/reject controls', () => {
    const comment = makeAdminComment({ deleteRequestedAt: '2024-03-10T00:00:00.000Z' })
    const html = stableHtml(renderInRouter(<AdminCommentRow comment={comment} {...rowProps} />))
    expect(html).toContain('申请删除')
    expect(html).toContain('aria-label="拒绝删除申请"')
    expect(html).toContain('aria-label="同意删除申请"')
  })

  it('renders the author website link when a safe href resolves', () => {
    const comment = makeAdminComment({ name: 'Bob', link: 'https://bob.example.com' })
    const html = stableHtml(renderInRouter(<AdminCommentRow comment={comment} {...rowProps} />))
    expect(html).toContain('href="https://bob.example.com"')
    expect(html).toContain('rel="nofollow noreferrer"')
    expect(html).toContain('访问 Bob 的网站')
  })

  it('renders the "replied to" hint when the parent comment is in the lookup map', () => {
    const parent = makeAdminComment({ id: '100', name: 'Carol' })
    const child = makeAdminComment({
      id: '101',
      rid: 100,
      rootId: '100',
      name: 'Dave',
    })
    const parentLookup = new Map<string, AdminComment>([[parent.id, parent]])
    const html = stableHtml(
      renderInRouter(<AdminCommentRow comment={child} {...rowProps} parentLookup={parentLookup} />),
    )
    expect(html).toContain('回复')
    expect(html).toContain('Carol')
  })
})

describe('snapshot: EditUserDialog', () => {
  it('renders nothing user-visible in the closed state', () => {
    const html = stableHtml(
      renderInRouter(<EditUserDialog comment={null} onClose={() => undefined} onSaved={() => undefined} />),
    )
    expect(html).not.toContain('编辑评论用户')
  })

  it('does not throw when rendered with an open comment target', () => {
    const comment = makeAdminComment({ name: 'Alice', email: 'alice@example.com' })
    expect(() =>
      renderInRouter(<EditUserDialog comment={comment} onClose={() => undefined} onSaved={() => undefined} />),
    ).not.toThrow()
  })
})
