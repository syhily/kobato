import { warmNotificationsDrawerChunk } from '@kobato/sdk/browser/notifications/LazyNotificationsDrawer'
import { NotificationBadge } from '@kobato/sdk/browser/notifications/NotificationBadge'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { BellIcon } from 'lucide-react'

import { SidebarMenuButton, SidebarMenuItem } from '@/ui/design/components/sidebar'

interface NavNotificationsProps {
  unreadCount: number | null
  onOpen: () => void
}

export function NavNotifications({ unreadCount, onOpen }: NavNotificationsProps) {
  const { t } = useI18n()
  return (
    <SidebarMenuItem>
      <SidebarMenuButton type="button" onClick={() => onOpen()} onPointerEnter={warmNotificationsDrawerChunk}>
        <BellIcon />
        <span className="flex-1 truncate">{t('public.chrome.notifications')}</span>
        <NotificationBadge count={unreadCount ?? 0} />
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}
