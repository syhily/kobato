import type { NavigationItem } from '@kobato/api/floor/settings/types'

import { renderInRouter } from '@tests/utils/render'
import { describe, expect, it } from 'vitest'

import { Header } from '@/ui/chrome/Header'

describe('security / tabnabbing — Header external nav links', () => {
  it('adds noopener noreferrer to navigation links with target="_blank"', () => {
    const navigation: NavigationItem[] = [
      { text: 'external', link: 'https://example.com', target: '_blank' },
      { text: 'same tab', link: '/about' },
    ]
    const html = renderInRouter(
      <Header
        navigation={navigation}
        currentUser={null}
        pathname="/"
        logoutRedirectTo="/"
        unreadCount={0}
        onOpenNotifications={() => undefined}
      />,
      '/',
    )
    expect(html).toContain('rel="noopener noreferrer"')
  })

  it('does not add a rel to same-tab navigation links', () => {
    const navigation: NavigationItem[] = [{ text: 'internal', link: '/about' }]
    const html = renderInRouter(
      <Header
        navigation={navigation}
        currentUser={null}
        pathname="/"
        logoutRedirectTo="/"
        unreadCount={0}
        onOpenNotifications={() => undefined}
      />,
      '/',
    )
    expect(html).not.toContain('rel="noopener noreferrer"')
  })
})
