import { Suspense, lazy, useState } from 'react'

import type { NotificationDetailPaneProps } from './NotificationDetailPane'

export interface LazyNotificationsDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  isAdmin: boolean
  unreadCount: number | null
  renderActionLink?: NotificationDetailPaneProps['renderActionLink']
}

const NotificationsDrawer = lazy(() =>
  import('./NotificationsDrawer').then((module) => ({
    default: module.NotificationsDrawer,
  })),
)

export const warmNotificationsDrawerChunk = () => void import('./NotificationsDrawer')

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
