import type { NotificationDetailPaneProps } from '@kobato/sdk/browser/notifications/NotificationDetailPane'

import { Suspense, lazy, useState } from 'react'

export interface LazyNotificationsDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  isAdmin: boolean
  unreadCount: number | null
  renderActionLink?: NotificationDetailPaneProps['renderActionLink']
}

const NotificationsDrawer = lazy(() =>
  import('@kobato/sdk/browser/notifications/NotificationsDrawer').then((module) => ({
    default: module.NotificationsDrawer,
  })),
)

export const warmNotificationsDrawerChunk = () => void import('@kobato/sdk/browser/notifications/NotificationsDrawer')

export function LazyNotificationsDrawer({ open, ...rest }: LazyNotificationsDrawerProps) {
  const [everOpened, setEverOpened] = useState(open)
  if (open && !everOpened) {
    setEverOpened(true)
  }
  if (!everOpened) {
    return null
  }
  return (
    <Suspense fallback={null}>
      <NotificationsDrawer open={open} {...rest} />
    </Suspense>
  )
}
