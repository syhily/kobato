import type { NotificationDto, NotificationTab } from '@kobato/api/contracts/public/notifications'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useInvalidateNotifications, usePatchNotificationReadState } from '@kobato/sdk/browser/use-notifications'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { onMutationError } from '@kobato/sdk/document/toast-api-error'
import { Button } from '@kobato/sdk/document/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@kobato/sdk/document/ui/sheet'
import { Tabs, TabsList, TabsTrigger } from '@kobato/sdk/document/ui/tabs'
import { useMutation } from '@tanstack/react-query'
import { CheckCheckIcon, SquarePenIcon } from 'lucide-react'
import { useState } from 'react'

import { ComposeNotificationDialog } from '@/ui/design/components/notifications/ComposeNotificationDialog'
import { NotificationBadge } from '@/ui/design/components/notifications/NotificationBadge'
import { NotificationDetailPane } from '@/ui/design/components/notifications/NotificationDetailPane'
import { NotificationListPane } from '@/ui/design/components/notifications/NotificationListPane'

interface NotificationsDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  isAdmin: boolean
  unreadCount: number | null
}

const TAB_VALUES: readonly NotificationTab[] = ['all', 'unread', 'direct', 'announce']

const TAB_LABEL_IDS: Record<NotificationTab, UiMessageId> = {
  all: 'notifications.tab.all',
  unread: 'notifications.tab.unread',
  direct: 'notifications.tab.direct',
  announce: 'notifications.tab.announce',
}

function isNotificationTab(value: unknown): value is NotificationTab {
  return TAB_VALUES.some((tab) => tab === value)
}

export function NotificationsDrawer({ open, onOpenChange, isAdmin, unreadCount }: NotificationsDrawerProps) {
  const { t } = useI18n()
  const [tab, setTab] = useState<NotificationTab>('all')
  const [selected, setSelected] = useState<NotificationDto | null>(null)
  const [lastSelectedId, setLastSelectedId] = useState<string | null>(null)
  const [composeOpen, setComposeOpen] = useState(false)
  const invalidate = useInvalidateNotifications()
  const patchReadState = usePatchNotificationReadState()

  const markAllRead = useMutation(
    orpcQuery.public.notifications.markRead.mutationOptions({
      onSuccess: (data) => {
        patchReadState([], true, data.count)
        void invalidate()
      },
      onError: onMutationError('admin.toast.operationFailed', t),
    }),
  )

  const closeDrawer = (next: boolean) => {
    onOpenChange(next)
    if (!next) {
      setSelected(null)
      setLastSelectedId(null)
    }
  }

  const openItem = (item: NotificationDto) => {
    setSelected(item)
    setLastSelectedId(item.id)
  }

  return (
    <Sheet open={open} onOpenChange={closeDrawer}>
      <SheetContent side="right" bare size="md">
        {selected === null ? (
          <>
            <SheetHeader variant="bar">
              <div className="flex-1">
                <SheetTitle size="base">
                  {t('public.chrome.notifications')}
                  <span className="ml-2">
                    <NotificationBadge count={unreadCount ?? 0} />
                  </span>
                </SheetTitle>
              </div>
              {isAdmin ? (
                <Button
                  variant="ghost"
                  size="iconSm"
                  onClick={() => setComposeOpen(true)}
                  aria-label={t('notifications.compose.title')}
                >
                  <SquarePenIcon className="size-4" />
                </Button>
              ) : null}
              <Button
                variant="ghost"
                size="iconSm"
                onClick={() => markAllRead.mutate({})}
                disabled={unreadCount === 0 || markAllRead.isPending}
                aria-label={t('notifications.markAllRead')}
              >
                <CheckCheckIcon className="size-4" />
              </Button>
            </SheetHeader>
            <div className="border-b px-4 py-2">
              <Tabs
                value={tab}
                onValueChange={(value) => {
                  if (isNotificationTab(value)) {
                    setTab(value)
                    setLastSelectedId(null)
                  }
                }}
              >
                <TabsList full>
                  {TAB_VALUES.map((value) => (
                    <TabsTrigger key={value} value={value}>
                      {t(TAB_LABEL_IDS[value])}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </div>
            <NotificationListPane
              key={tab}
              tab={tab}
              onOpen={openItem}
              focusItemId={lastSelectedId ?? undefined}
              onFocusHandled={() => setLastSelectedId(null)}
            />
          </>
        ) : (
          <NotificationDetailPane
            item={selected}
            isAdmin={isAdmin}
            onBack={() => setSelected(null)}
            onClose={() => closeDrawer(false)}
          />
        )}
      </SheetContent>
      {isAdmin ? <ComposeNotificationDialog open={composeOpen} onOpenChange={setComposeOpen} /> : null}
    </Sheet>
  )
}
