import type { MyCommentItem } from '@kobato/api/contracts/account/comments'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { makeCommentBody } from '@kobato/api/tests/utils/catalog'
import { renderInRouter, stableHtml } from '@kobato/ui/tests/utils/render'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { MyCommentsView } from '@/ui/account/MyCommentsView'

const queryMocks = typedQueryMocks()

queryMocks.query = {
  data: null,
  isLoading: false,
  isPending: false,
  isFetching: false,
  isError: false,
  error: null,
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

queryMocks.infinite = {
  data: { pages: unsafeCast<{ items: MyCommentItem[]; total: number; hasMore: boolean }[]>([]) },
  isLoading: false,
  isPending: false,
  isFetching: false,
  isFetchingNextPage: false,
  hasNextPage: false,
  error: null,
  fetchNextPage: vi.fn(),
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

vi.mock('@kobato/ui/components/CommentMarkdownEditor', () => ({
  CommentMarkdownEditor: () => <div data-testid="comment-body-editor">CommentMarkdownEditor</div>,
}))

let seq = 0
function makeContent(text: string): string {
  return `<p>${text}</p>`
}

function makeMyComment(overrides: Partial<MyCommentItem> = {}): MyCommentItem {
  seq += 1
  return {
    id: overrides.id ?? `c-${seq}`,
    body: overrides.body ?? makeCommentBody(`Comment ${seq}`),
    content: overrides.content ?? makeContent(`Comment ${seq}`),
    createdAtIso: overrides.createdAtIso ?? '2024-03-12T08:30:00.000Z',
    deletedAtIso: overrides.deletedAtIso ?? null,
    deleteRequestedAtIso: overrides.deleteRequestedAtIso ?? null,
    isPending: overrides.isPending ?? false,
    entity: overrides.entity ?? { title: 'Hello World', permalink: '/posts/hello' },
    parent: overrides.parent ?? null,
  }
}

const currentUser = { id: 'user-1', name: 'Alice', email: 'alice@example.com' }

const defaultProps = {
  status: 'all' as const,
  q: '',
  entity: null,
  entityOptions: [],
  currentUser,
}

describe('snapshot: MyCommentsView data-loaded', () => {
  beforeEach(() => {
    queryMocks.infinite = {
      data: { pages: [] },
      isLoading: false,
      isPending: false,
      isFetching: false,
      isFetchingNextPage: false,
      hasNextPage: false,
      error: null,
      fetchNextPage: vi.fn(),
      isError: false,
      isFetchNextPageError: false,
      refetch: vi.fn(),
    }
    queryMocks.query = {
      data: { entities: [] },
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
  })

  it('renders the populated list when data resolves (covers the items.map branch)', () => {
    queryMocks.infinite = {
      ...queryMocks.infinite,
      data: {
        pages: [
          {
            items: [
              makeMyComment({ id: '1', content: makeContent('First thought') }),
              makeMyComment({
                id: '2',
                content: makeContent('Second thought'),
                isPending: true,
                entity: { title: 'Draft Post', permalink: '/posts/draft' },
              }),
            ],
            total: 2,
            hasMore: false,
          },
        ],
      },
      isLoading: false,
      isFetching: false,
      isError: false,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
      hasNextPage: false,
      error: null,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    }
    const html = stableHtml(renderInRouter(<MyCommentsView {...defaultProps} />, '/admin/me/comments'))
    expect(html).toContain('我的评论')
    expect(html).toContain('共')
    expect(html).toContain('2')
    expect(html).toContain('条评论')
    expect(html).toContain('data-slot="my-comment-row"')
    expect(html).toContain('First thought')
    expect(html).toContain('Second thought')
    expect(html).toContain('Alice')
    expect(html).toContain('Hello World')
    expect(html).toContain('/posts/hello')
    expect(html).toContain('Draft Post')
    expect(html).toContain('待审核')
    expect(html).toContain('已加载全部评论')
    expect(html).toContain('aria-label="修改评论"')
    expect(html).toContain('aria-label="申请删除"')
  })

  it('renders the empty-state branch when the resolved list is empty', () => {
    queryMocks.infinite = {
      ...queryMocks.infinite,
      data: { pages: [{ items: [], total: 0, hasMore: false }] },
      isLoading: false,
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
    const html = stableHtml(renderInRouter(<MyCommentsView {...defaultProps} />, '/admin/me/comments'))
    expect(html).toContain('我的评论')
    expect(html).toContain('暂无评论')
    expect(html).toContain('0')
    expect(html).not.toContain('data-slot="my-comment-row"')
    expect(html).not.toContain('已加载全部评论')
  })

  it('renders the delete-requested branch with the revoke affordance', () => {
    queryMocks.infinite = {
      ...queryMocks.infinite,
      data: {
        pages: [
          {
            items: [
              makeMyComment({
                id: '1',
                content: makeContent('Please hide this'),
                deleteRequestedAtIso: '2024-03-10T00:00:00.000Z',
              }),
            ],
            total: 1,
            hasMore: false,
          },
        ],
      },
      isLoading: false,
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
    const html = stableHtml(renderInRouter(<MyCommentsView {...defaultProps} />, '/admin/me/comments'))
    expect(html).toContain('已申请删除')
    expect(html).toContain('aria-label="撤回删除"')
    expect(html).toContain('撤回删除')
    expect(html).not.toContain('aria-label="修改评论"')
  })

  it('renders the soft-deleted branch without action affordances', () => {
    queryMocks.infinite = {
      ...queryMocks.infinite,
      data: {
        pages: [
          {
            items: [
              makeMyComment({
                id: '1',
                content: makeContent('Gone'),
                deletedAtIso: '2024-03-09T00:00:00.000Z',
              }),
            ],
            total: 1,
            hasMore: false,
          },
        ],
      },
      isLoading: false,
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
    const html = stableHtml(renderInRouter(<MyCommentsView {...defaultProps} />, '/admin/me/comments'))
    expect(html).toContain('已删除')
    expect(html).not.toContain('aria-label="修改评论"')
    expect(html).not.toContain('aria-label="申请删除"')
    expect(html).not.toContain('aria-label="撤回删除"')
  })

  it('renders the parent-reply hint branch for a nested comment', () => {
    queryMocks.infinite = {
      ...queryMocks.infinite,
      data: {
        pages: [
          {
            items: [
              makeMyComment({
                id: '1',
                content: makeContent('A reply'),
                parent: { name: 'Bob', excerpt: 'Original thought', isDeleted: false },
              }),
            ],
            total: 1,
            hasMore: false,
          },
        ],
      },
      isLoading: false,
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
    const html = stableHtml(renderInRouter(<MyCommentsView {...defaultProps} />, '/admin/me/comments'))
    expect(html).toContain('回复')
    expect(html).toContain('Bob')
    expect(html).toContain('Original thought')
  })

  it('renders the row without the end-of-list copy when hasMore is true', () => {
    queryMocks.infinite = {
      ...queryMocks.infinite,
      data: {
        pages: [{ items: [makeMyComment({ id: '1' })], total: 30, hasMore: true }],
      },
      hasNextPage: true,
      isFetchingNextPage: false,
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      isFetchNextPageError: false,
      error: null,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    }
    const html = stableHtml(renderInRouter(<MyCommentsView {...defaultProps} />, '/admin/me/comments'))
    expect(html).toContain('data-slot="my-comment-row"')
    expect(html).not.toContain('已加载全部评论')
  })
})
