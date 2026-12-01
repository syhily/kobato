import type { AdminFriendDto } from '@kobato/api/contracts/admin/friends'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { makeAdminFriend } from '@kobato/api/tests/utils/catalog'
import { renderInRouter, renderToHtml, stableHtml } from '@kobato/ui/tests/utils/render'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { EditFriendDialog } from '@/ui/friends/EditFriendDialog'
import { FriendsView } from '@/ui/friends/FriendsView'

const queryMocks = typedQueryMocks()

queryMocks.infinite = {
  data: { pages: unsafeCast<unknown[]>([]) },
  isLoading: true,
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

describe('snapshot: FriendsView', () => {
  beforeEach(() => {
    queryMocks.infinite = {
      data: { pages: [] },
      isLoading: true,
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
    queryMocks.mutation = {
      mutate: vi.fn(),
      mutateAsync: vi.fn(),
      isPending: false,
      isError: false,
      isSuccess: false,
      error: null,
    }
  })

  it('renders the header, search box, include-hidden toggle and skeleton while loading', () => {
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
    const html = stableHtml(renderInRouter(<FriendsView />, '/admin/links'))
    expect(html).toContain('友链管理')
    expect(html).toContain('公共页面以随机顺序展示')
    expect(html).toContain('搜索站名、简介或主页 URL')
    expect(html).toContain('包含已隐藏')
    expect(html).toContain('新增友链')
    expect(html).toContain('skeleton')
  })

  it('renders the empty state once the fetch resolves without rows', () => {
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
    const html = stableHtml(renderInRouter(<FriendsView />, '/admin/links'))
    expect(html).toContain('友链管理')
    expect(html).toContain('未找到友链')
  })
})

describe('snapshot: EditFriendDialog', () => {
  it('renders nothing while closed (friend === undefined)', () => {
    const html = stableHtml(
      renderToHtml(<EditFriendDialog friend={undefined} onClose={() => undefined} onSaved={() => undefined} />),
    )
    expect(html).toBe('')
  })

  it('renders the new-friend form for the null (create) target', () => {
    function Wrapper() {
      const [target, setTarget] = useState<AdminFriendDto | null | undefined>(undefined)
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
    expect(html).toContain('创建')
  })

  it('renders the edit form pre-filled from an existing friend fixture', () => {
    const friend = makeAdminFriend({ website: '老朋友的博客', homepage: 'https://old.example.com' })
    function Wrapper() {
      const [target, setTarget] = useState<AdminFriendDto | null | undefined>(undefined)
      if (target === undefined) {
        setTarget(friend)
      }
      return <EditFriendDialog friend={target} onClose={() => undefined} onSaved={() => undefined} />
    }
    const html = stableHtml(renderToHtml(<Wrapper />))
    expect(html).toContain('编辑友链')
    expect(html).toContain('修改友链信息')
    expect(html).toContain('friend-website')
    expect(html).toContain('friend-poster')
    expect(html).toContain('保存')
  })
})
