import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { asRoute } from '@kobato/test/route-test-utils'
import { renderInRouter, stableHtml, testQueryClient } from '@tests/utils/render'
import { describe, expect, it } from 'vitest'

import MyProfileRoute from '@/routes/admin/me/profile'

describe('snapshot: routes/admin/me/profile', () => {
  it('renders the my profile route', () => {
    const Route = asRoute(MyProfileRoute)
    testQueryClient.clear()
    testQueryClient.setQueryData(orpcQuery.account.profile.queryOptions().queryKey, {
      user: {
        id: '1',
        name: 'Alice',
        email: 'alice@example.com',
        link: '',
        role: 'admin',
        badgeName: '',
        badgeColor: '',
        createdAt: '2024-01-01T00:00:00.000Z',
        lastIp: null,
        lastUa: null,
        loginMethod: 'password',
      },
      passkeyEnabled: false,
      mailReady: false,
    })
    testQueryClient.setQueryData(orpcQuery.account.comments.myCounts.queryOptions().queryKey, {
      total: 0,
      pending: 0,
      deleted: 0,
      deleteRequested: 0,
    })
    const html = stableHtml(renderInRouter(<Route />, '/admin/me/profile'))
    expect(html).toContain('个人信息')
    expect(html).toContain('Alice')
    expect(html).toContain('alice@example.com')
    expect(html).toContain('管理员')
    expect(html).toContain('统计信息')
  })
})
