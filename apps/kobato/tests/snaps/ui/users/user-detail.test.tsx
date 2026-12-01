import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { makeAdminUser } from '@kobato/api/tests/utils/catalog'
import { renderInRouter, renderToHtml, stableHtml } from '@kobato/ui/tests/utils/render'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { UserDetailView } from '@/ui/users/UserDetailView'
import { UserEditForm } from '@/ui/users/UserEditForm'
import { UserOperationsCard } from '@/ui/users/UserOperationsCard'

const queryMocks = typedQueryMocks()

queryMocks.mutation = {
  mutate: vi.fn(),
  isPending: false,
  error: unsafeCast<{ message: string } | null>(null),
  mutateAsync: vi.fn(),
  isError: false,
  isSuccess: false,
}

beforeEach(() => {
  queryMocks.mutation = {
    mutate: vi.fn(),
    isPending: false,
    error: null,
    mutateAsync: vi.fn(),
    isError: false,
    isSuccess: false,
  }
})

describe('snapshot: UserEditForm', () => {
  it('renders the form', () => {
    const user = makeAdminUser({
      id: 'user-1',
      name: 'Alice',
      email: 'alice@example.com',
      link: 'https://example.com',
      badgeName: 'VIP',
      badgeColor: '#ff0000',
      badgeTextColor: '#ffffff',
    })
    const html = stableHtml(renderToHtml(<UserEditForm user={user} />))
    expect(html).toContain('编辑信息')
    expect(html).toContain('Alice')
    expect(html).toContain('alice@example.com')
    expect(html).toContain('VIP')
    expect(html).toContain('保存')
  })

  it('renders with update error', () => {
    queryMocks.mutation = {
      mutate: vi.fn(),
      isPending: false,
      error: { message: '邮箱已被占用' },
      mutateAsync: vi.fn(),
      isError: false,
      isSuccess: false,
    }
    const user = makeAdminUser({ id: 'user-1', name: 'Alice', email: 'alice@example.com' })
    const html = stableHtml(renderToHtml(<UserEditForm user={user} />))
    expect(html).toContain('邮箱已被占用')
  })
})

describe('snapshot: UserOperationsCard', () => {
  it('renders operations for a normal author', () => {
    const user = makeAdminUser({
      id: 'user-2',
      name: 'Bob',
      role: 'author',
      commentCount: 5,
      pendingCount: 2,
      passkeyCount: 1,
    })
    const html = stableHtml(
      renderToHtml(
        <UserOperationsCard user={user} currentUserId="user-1" passkeyEnabled={true} onDeleted={() => undefined} />,
      ),
    )
    expect(html).toContain('操作')
    expect(html).toContain('发送重置邮件')
    expect(html).toContain('强制全部登出')
    expect(html).toContain('清除 Passkey')
    expect(html).toContain('禁言')
    expect(html).toContain('通过全部待审')
    expect(html).toContain('软删除用户')
    expect(html).toContain('删除其全部评论')
  })

  it('renders operations for self admin', () => {
    const user = makeAdminUser({ id: 'user-1', name: 'Alice', role: 'admin' })
    const html = stableHtml(
      renderToHtml(
        <UserOperationsCard user={user} currentUserId="user-1" passkeyEnabled={false} onDeleted={() => undefined} />,
      ),
    )
    expect(html).toContain('操作')
    expect(html).not.toContain('软删除用户')
    expect(html).not.toContain('删除其全部评论')
  })

  it('renders operations for a muted visitor', () => {
    const user = makeAdminUser({
      id: 'user-3',
      name: 'Carol',
      role: 'visitor',
      isMuted: true,
    })
    const html = stableHtml(
      renderToHtml(
        <UserOperationsCard user={user} currentUserId="user-1" passkeyEnabled={false} onDeleted={() => undefined} />,
      ),
    )
    expect(html).toContain('解除禁言')
  })
})

describe('snapshot: UserDetailView', () => {
  it('renders skeleton while loading', () => {
    const html = stableHtml(
      renderInRouter(
        <UserDetailView userId="user-1" currentUserId="admin-1" navigate={vi.fn()} passkeyEnabled={false} />,
      ),
    )
    expect(html).toContain('skeleton')
  })
})
