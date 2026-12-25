import type { NotificationDto, NotificationTab } from '@kobato/api/contracts/account/notifications'

import { ComposeNotificationDialog } from '@kobato/sdk/browser/notifications/ComposeNotificationDialog'
import { NotificationBadge } from '@kobato/sdk/browser/notifications/NotificationBadge'
import {
  NotificationDetailPane,
  type NotificationDetailPaneProps,
} from '@kobato/sdk/browser/notifications/NotificationDetailPane'
import { NotificationListPane } from '@kobato/sdk/browser/notifications/NotificationListPane'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useInvalidateNotifications, usePatchNotificationReadState } from '@kobato/sdk/browser/use-notifications'
import { type I18nValue, useI18n } from '@kobato/sdk/document/I18nProvider'
import { onMutationError } from '@kobato/sdk/document/toast-api-error'
import { Button } from '@kobato/sdk/document/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@kobato/sdk/document/ui/sheet'
import { Tabs, TabsList, TabsTrigger } from '@kobato/sdk/document/ui/tabs'
import { useMutation } from '@tanstack/react-query'
import { CheckCheckIcon, SquarePenIcon } from 'lucide-react'
import { useState } from 'react'

interface NotificationsDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  isAdmin: boolean
  unreadCount: number | null
  renderActionLink?: NotificationDetailPaneProps['renderActionLink']
}

const TAB_VALUES: readonly NotificationTab[] = ['all', 'unread', 'direct', 'announce']

const TAB_LABEL_IDS: Record<NotificationTab, Parameters<I18nValue['t']>[0]> = {
  all: 'notifications.tab.all',
  unread: 'notifications.tab.unread',
  direct: 'notifications.tab.direct',
  announce: 'notifications.tab.announce',
}

function isNotificationTab(value: unknown): value is NotificationTab {
  return TAB_VALUES.some((tab) => tab === value)
}

export function NotificationsDrawer({
  open,
  onOpenChange,
  isAdmin,
  unreadCount,
  renderActionLink,
}: NotificationsDrawerProps) {
  const { t } = useI18n()
  const [tab, setTab] = useState<NotificationTab>('all')
  const [selected, setSelected] = useState<NotificationDto | null>(null)
  const [lastSelectedId, setLastSelectedId] = useState<string | null>(null)
  const [composeOpen, setComposeOpen] = useState(false)
  const invalidate = useInvalidateNotifications()
  const patchReadState = usePatchNotificationReadState()

  const markAllRead = useMutation(
    orpcQuery.account.notifications.markRead.mutationOptions({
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
      <SheetContent side="right" className="gap-0 p-0 sm:max-w-md">
        {selected === null ? (
          <>
            <SheetHeader className="flex-row items-center gap-2 border-b pr-12">
              <div className="flex-1">
                <SheetTitle className="text-base">
                  {t('public.chrome.notifications')}
                  <NotificationBadge count={unreadCount ?? 0} className="ml-2" />
                </SheetTitle>
              </div>
              {isAdmin ? (
                <Button
                  onClick={() => setComposeOpen(true)}
                  aria-label={t('notifications.compose.title')}
                  variant="ghost"
                  size="icon"
                  className="size-8"
                >
                  <SquarePenIcon className="size-4" />
                </Button>
              ) : null}
              <Button
                onClick={() => markAllRead.mutate({})}
                disabled={unreadCount === 0 || markAllRead.isPending}
                aria-label={t('notifications.markAllRead')}
                variant="ghost"
                size="icon"
                className="size-8"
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
                <TabsList className="w-full">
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
            renderActionLink={renderActionLink}
          />
        )}
      </SheetContent>
      {isAdmin ? <ComposeNotificationDialog open={composeOpen} onOpenChange={setComposeOpen} /> : null}
    </Sheet>
  )
}
