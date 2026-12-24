import { LazyNotificationsDrawer } from '@kobato/sdk/browser/notifications/LazyNotificationsDrawer'
import { useUnreadNotificationCount } from '@kobato/sdk/browser/use-notifications'
import { useState } from 'react'
import { Link } from 'react-router'

import type { AdminShellProps } from '@/ui/shell/AdminShell'

import { Sidebar } from '@/ui/design/components/sidebar'
import { AppSidebarContent } from '@/ui/shell/AppSidebarContent'
import { AppSidebarFooter } from '@/ui/shell/AppSidebarFooter'
import { AppSidebarHeader } from '@/ui/shell/AppSidebarHeader'

interface AppSidebarProps {
  currentUser: AdminShellProps['currentUser']
  siteTitle?: string
  pendingCommentCount?: number
  pendingWebmentionCount?: number
  userCount?: number
}

export function AppSidebar({
  currentUser,
  siteTitle,
  pendingCommentCount,
  pendingWebmentionCount,
  userCount,
}: AppSidebarProps) {
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const unreadCount = useUnreadNotificationCount()
  const openNotifications = () => setNotificationsOpen(true)

  return (
    <Sidebar collapsible="none">
      <AppSidebarHeader siteTitle={siteTitle} />
      <AppSidebarContent
        role={currentUser.role}
        unreadCount={unreadCount}
        onOpenNotifications={openNotifications}
        pendingCommentCount={pendingCommentCount}
        pendingWebmentionCount={pendingWebmentionCount}
        userCount={userCount}
      />
      <AppSidebarFooter
        id={currentUser.id}
        name={currentUser.name}
        email={currentUser.email}
        unreadCount={unreadCount}
      />
      <LazyNotificationsDrawer
        open={notificationsOpen}
        onOpenChange={setNotificationsOpen}
        isAdmin={currentUser.role === 'admin'}
        unreadCount={unreadCount}
        renderActionLink={(href) => <Link to={href} />}
      />
    </Sidebar>
  )
}
