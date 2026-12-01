import type { AdminFriendDto } from '@kobato/api/contracts/admin/friends'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { renderInRouter, stableHtml } from '@kobato/ui/tests/utils/render'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { FriendsView } from '@/ui/friends/FriendsView'

const queryMocks = typedQueryMocks()

queryMocks.infinite = {
  data: { pages: [{ friends: unsafeCast<AdminFriendDto[]>([]), total: 0, hasMore: false }] },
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

queryMocks.query = {
  data: unsafeCast<{ friends: AdminFriendDto[] } | undefined>(undefined),
  isLoading: false,
  error: null,
  isPending: false,
  isFetching: false,
  isError: false,
  refetch: vi.fn(),
}

queryMocks.mutation = {
  mutate: vi.fn(),
  isPending: false,
  mutateAsync: vi.fn(),
  isError: false,
  isSuccess: false,
  error: null,
}

queryMocks.queryClient = {
  invalidateQueries: vi.fn(),
  setQueryData: vi.fn(),
  removeQueries: vi.fn(),
  cancelQueries: vi.fn(),
}

vi.mock('@kobato/ui/components/dialog', () => import('@tests/utils/dialog'))

function makePendingFriend(overrides: Partial<AdminFriendDto> = {}): AdminFriendDto {
  return {
    id: 'pending-1',
    website: '申请者',
    description: null,
    homepage: 'https://applicant.example.com',
    poster: '',
    rssUrl: null,
    visible: false,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('snapshot: FriendsView pending bucket', () => {
  beforeEach(() => {
    queryMocks.infinite = {
      data: { pages: [{ friends: [], total: 0, hasMore: false }] },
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
    queryMocks.query = {
      data: undefined,
      isLoading: false,
      error: null,
      isPending: false,
      isFetching: false,
      isError: false,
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

  it('stays hidden while the pending query has no rows', () => {
    queryMocks.query = {
      ...queryMocks.query,
      data: { friends: [] },
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    const html = stableHtml(renderInRouter(<FriendsView />, '/admin/links'))
    expect(html).not.toContain('待审核申请')
  })

  it('renders pending rows with approve/edit/delete affordances', () => {
    queryMocks.query = {
      ...queryMocks.query,
      data: { friends: [makePendingFriend({ poster: 'https://applicant.example.com/cover.jpg' })] },
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    const html = stableHtml(renderInRouter(<FriendsView />, '/admin/links'))
    expect(html).toContain('待审核申请')
    expect(html).toContain('申请者')
    expect(html).toContain('https://applicant.example.com')
    expect(html).toContain('通过友链 申请者')
    expect(html).toContain('删除友链 申请者')
  })

  it('keeps approve disabled for a custom remote poster until it is uploaded', () => {
    queryMocks.query = {
      ...queryMocks.query,
      data: {
        friends: [makePendingFriend({ poster: 'https://applicant.example.com/cover.jpg' })],
      },
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    const html = stableHtml(renderInRouter(<FriendsView />, '/admin/links'))
    expect(html).toContain('请先编辑友链并从后台上传封面图，再通过审核')
    expect(html).toContain('disabled=""')
  })

  it('keeps approve disabled until a poster is filled in', () => {
    queryMocks.query = {
      ...queryMocks.query,
      data: { friends: [makePendingFriend()] },
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    const html = stableHtml(renderInRouter(<FriendsView />, '/admin/links'))
    expect(html).toContain('待审核申请')
    expect(html).toContain('无封面')
    expect(html).toContain('请先编辑友链并从后台上传封面图，再通过审核')
    expect(html).toContain('通过友链 申请者')
  })
})
