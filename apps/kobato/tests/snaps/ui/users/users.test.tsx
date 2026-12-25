// @vitest-environment happy-dom
import type { AdminUserDto } from '@kobato/api/contracts/admin/users'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { makeAdminUser } from '@kobato/api/tests/utils/catalog'
import { makeList } from '@tests/utils/admin-list-fixture'
import { parseFragment, renderInRouter, renderToHtml, stableHtml } from '@tests/utils/render'
import { describe, expect, it } from 'vitest'

import { InviteAuthorDialog } from '@/ui/users/InviteAuthorDialog'
import { UsersTable } from '@/ui/users/UsersTable'
import { UsersToolbar } from '@/ui/users/UsersToolbar'
import { UsersView } from '@/ui/users/UsersView'

describe('snapshot: UsersView', () => {
  it('renders the loading state', () => {
    const html = stableHtml(renderInRouter(<UsersView />))
    expect(html).toContain('用户管理')
    expect(html).toContain('搜索用户名或邮箱')
    expect(html).toContain('邀请作者')
  })
})

describe('snapshot: UsersTable', () => {
  it('renders rows', () => {
    const rows = [
      makeAdminUser({
        id: 'user-1',
        name: 'Alice',
        email: 'alice@example.com',
        role: 'admin',
      }),
      makeAdminUser({
        id: 'user-2',
        name: 'Bob',
        email: 'bob@example.com',
        role: 'author',
        isMuted: true,
      }),
      makeAdminUser({
        id: 'user-3',
        name: 'Carol',
        email: 'carol@example.com',
        role: 'visitor',
        deletedAt: '2024-03-01T00:00:00.000Z',
      }),
    ]
    const html = stableHtml(
      renderInRouter(<UsersTable list={makeList({ rows })} config={TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!} />),
    )
    expect(html).toContain('Alice')
    expect(html).toContain('Bob')
    expect(html).toContain('Carol')
    expect(html).toContain('/admin/security/users/user-1')
    expect(html).toContain('已禁言')
    expect(html).toContain('已删除')
    expect(parseFragment(html).querySelector('tfoot tr td[colspan="4"]')!.textContent).toContain('已加载全部用户')
  })

  it('renders loading skeleton', () => {
    const html = stableHtml(
      renderInRouter(
        <UsersTable
          list={makeList<AdminUserDto>({ isLoading: true })}
          config={TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!}
        />,
      ),
    )
    expect(html).toContain('skeleton')
  })

  it('renders empty state', () => {
    const html = stableHtml(
      renderInRouter(<UsersTable list={makeList<AdminUserDto>()} config={TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!} />),
    )
    expect(html).toContain('未找到用户')
    const emptyCell = parseFragment(html).querySelector('tbody tr td[colspan="4"]')
    expect(emptyCell).toBeTruthy()
    expect(emptyCell!.textContent).toContain('未找到用户')
  })
})

describe('snapshot: UsersToolbar', () => {
  it('renders default state', () => {
    const html = stableHtml(
      renderInRouter(
        <UsersToolbar
          roleFilter="all"
          sortBy="recent"
          includeDeleted={false}
          onRoleChange={() => undefined}
          onSortByChange={() => undefined}
          onIncludeDeletedChange={() => undefined}
        />,
      ),
    )
    expect(html).toContain('筛选')
    expect(html).toContain('lucide-funnel')
  })

  it('renders active filter state', () => {
    const html = stableHtml(
      renderInRouter(
        <UsersToolbar
          roleFilter="admin"
          sortBy="commentCount"
          includeDeleted={true}
          onRoleChange={() => undefined}
          onSortByChange={() => undefined}
          onIncludeDeletedChange={() => undefined}
        />,
      ),
    )
    expect(html).toContain('筛选')
    expect(html).toContain('bg-secondary')
    expect(html).not.toContain('border-foreground/30')
  })
})

describe('snapshot: InviteAuthorDialog', () => {
  it('renders closed', () => {
    const html = stableHtml(
      renderToHtml(<InviteAuthorDialog open={false} onClose={() => undefined} onInvited={() => undefined} />),
    )
    expect(html).toBe('')
  })
})
