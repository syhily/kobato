import type { AdminFriendDto } from '@kobato/api/contracts/admin/friends'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { makeAdminFriend } from '@kobato/api/tests/utils/catalog'
import { renderToHtml, stableHtml } from '@kobato/ui/tests/utils/render'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { EditFriendDialog } from '@/ui/friends/EditFriendDialog'
import { FriendRow, FriendsSkeleton } from '@/ui/friends/FriendRow'
import { FriendsView } from '@/ui/friends/FriendsView'

const queryMocks = typedQueryMocks()

queryMocks.query = {
  data: null,
  isPending: false,
  isFetching: false,
  error: null,
  refetch: vi.fn(),
  isLoading: false,
  isError: false,
}

queryMocks.mutation = {
  mutate: vi.fn(),
  isPending: false,
  mutateAsync: vi.fn(),
  isError: false,
  isSuccess: false,
  error: null,
}

queryMocks.infinite = {
  data: { pages: unsafeCast<unknown[]>([]) },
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

vi.mock('@kobato/ui/components/dialog', () => import('@tests/utils/dialog'))

describe('snapshot: FriendsView', () => {
  it('renders the loading skeleton while fetching', () => {
    queryMocks.infinite = {
      ...queryMocks.infinite,
      isLoading: true,
      data: { pages: [] },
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
    const html = stableHtml(renderToHtml(<FriendsView />))
    expect(html).toContain('友链管理')
    expect(html).toContain('skeleton')
  })

  it('renders the empty state when no friends exist', () => {
    queryMocks.infinite = {
      ...queryMocks.infinite,
      isLoading: false,
      data: { pages: [{ friends: [], total: 0, hasMore: false }] },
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
    const html = stableHtml(renderToHtml(<FriendsView />))
    expect(html).toContain('友链管理')
    expect(html).toContain('未找到友链')
    expect(html).toContain('新增友链')
  })

  it('renders a list of friends', () => {
    const friend = makeAdminFriend({ website: '友链一号', homepage: 'https://friend1.example.com' })
    queryMocks.infinite = {
      ...queryMocks.infinite,
      isLoading: false,
      data: { pages: [{ friends: [friend], total: 1, hasMore: false }] },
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
    const html = stableHtml(renderToHtml(<FriendsView />))
    expect(html).toContain('友链一号')
    expect(html).toContain('https://friend1.example.com')
    expect(html).toContain('已加载全部友链')
  })
})

describe('snapshot: FriendRow', () => {
  it('renders a visible friend with homepage link and description', () => {
    const friend = makeAdminFriend({
      website: 'Alice 的博客',
      homepage: 'https://alice.example.com',
      description: 'Alice 写代码的地方',
      poster: '/images/friends/alice.jpg',
      visible: true,
    })
    const html = stableHtml(
      renderToHtml(<FriendRow friend={friend} disabled={false} onEdit={() => undefined} onDelete={() => undefined} />),
    )
    expect(html).toContain('Alice 的博客')
    expect(html).toContain('https://alice.example.com')
    expect(html).toContain('Alice 写代码的地方')
    expect(html).toContain('/images/friends/alice.jpg')
    expect(html).toContain('显示')
  })

  it('renders a hidden friend without a safe homepage link', () => {
    const friend = makeAdminFriend({
      website: 'Bob 的博客',
      homepage: 'not-a-url',
      description: null,
      visible: false,
    })
    const html = stableHtml(
      renderToHtml(<FriendRow friend={friend} disabled={true} onEdit={() => undefined} onDelete={() => undefined} />),
    )
    expect(html).toContain('Bob 的博客')
    expect(html).toContain('not-a-url')
    expect(html).toContain('隐藏')
    expect(html).toContain('disabled=""')
  })
})

describe('snapshot: FriendsSkeleton', () => {
  it('renders placeholder rows', () => {
    const html = stableHtml(renderToHtml(<FriendsSkeleton />))
    expect(html).toContain('skeleton')
  })
})

describe('snapshot: EditFriendDialog', () => {
  it('renders nothing when closed', () => {
    const html = stableHtml(
      renderToHtml(<EditFriendDialog friend={undefined} onClose={() => undefined} onSaved={() => undefined} />),
    )
    expect(html).toBe('')
  })

  it('renders the new-friend form when opened for creation', () => {
    function Wrapper() {
      const [target, setTarget] = useState<null | undefined>(undefined)
      if (target === undefined) {
        setTarget(null)
      }
      return <EditFriendDialog friend={target} onClose={() => undefined} onSaved={() => undefined} />
    }
    const html = stableHtml(renderToHtml(<Wrapper />))
    expect(html).toContain('新增友链')
    expect(html).toContain('friend-website')
    expect(html).toContain('friend-homepage')
    expect(html).toContain('friend-poster')
    expect(html).toContain('friend-visible')
    expect(html).toContain('创建')
  })

  it('renders the edit form for an existing friend', () => {
    const friend = makeAdminFriend({ website: '老朋友的博客' })
    function Wrapper() {
      const [target, setTarget] = useState<AdminFriendDto | undefined>(undefined)
      if (target === undefined) {
        setTarget(friend)
      }
      return <EditFriendDialog friend={target} onClose={() => undefined} onSaved={() => undefined} />
    }
    const html = stableHtml(renderToHtml(<Wrapper />))
    expect(html).toContain('编辑友链')
    expect(html).toContain('friend-website')
    expect(html).toContain('friend-poster')
    expect(html).toContain('保存')
  })
})
