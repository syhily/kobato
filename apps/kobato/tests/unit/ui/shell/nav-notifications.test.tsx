// @vitest-environment happy-dom

import { fireEvent, render, screen } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { describe, expect, it, vi } from 'vitest'

import { SidebarProvider } from '@/ui/design/components/sidebar'
import { NavNotifications } from '@/ui/shell/NavNotifications'

function renderNav(ui: React.ReactElement) {
  return render(wrapWithI18n(<SidebarProvider>{ui}</SidebarProvider>))
}

describe('ui/admin/shell/NavNotifications', () => {
  it('renders the unread badge from the prop and hides it at zero', () => {
    const { rerender } = renderNav(<NavNotifications unreadCount={3} onOpen={() => undefined} />)

    expect(screen.getByText('消息通知')).toBeTruthy()
    expect(screen.getByText('3')).toBeTruthy()

    rerender(
      wrapWithI18n(
        <SidebarProvider>
          <NavNotifications unreadCount={0} onOpen={() => undefined} />
        </SidebarProvider>,
      ),
    )
    expect(screen.queryByText('3')).toBeNull()
  })

  it('caps the badge at 99+', () => {
    renderNav(<NavNotifications unreadCount={128} onOpen={() => undefined} />)
    expect(screen.getByText('99+')).toBeTruthy()
  })

  it('calls onOpen on click — the shell owns the drawer and the count', () => {
    const onOpen = vi.fn()
    renderNav(<NavNotifications unreadCount={2} onOpen={onOpen} />)

    fireEvent.click(screen.getByText('消息通知'))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })
})
