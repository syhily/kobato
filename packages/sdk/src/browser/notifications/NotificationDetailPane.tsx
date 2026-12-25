import type { NotificationDto } from '@kobato/api/contracts/account/notifications'
import type { ComponentProps, ReactElement } from 'react'

import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useInvalidateNotifications, usePatchNotificationReadState } from '@kobato/sdk/browser/use-notifications'
import { useSiteIdentity } from '@kobato/sdk/document/blog-settings-context'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { formatNotificationTime, notificationMeta } from '@kobato/sdk/document/notification-meta'
import { onMutationError } from '@kobato/sdk/document/toast-api-error'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@kobato/sdk/document/ui/alert-dialog'
import { Button } from '@kobato/sdk/document/ui/button'
import { Textarea } from '@kobato/sdk/document/ui/textarea'
import { useNow } from '@kobato/sdk/document/use-now'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowLeftIcon, ExternalLinkIcon, Loader2Icon, SendIcon, Undo2Icon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

function DefaultActionAnchor({ children, ...rest }: ComponentProps<'a'>) {
  return <a {...rest}>{children}</a>
}

type RenderNotificationActionLink = (href: string) => ReactElement

export interface NotificationDetailPaneProps {
  item: NotificationDto
  isAdmin: boolean
  onBack: () => void
  onClose: () => void
  renderActionLink?: RenderNotificationActionLink
}

export function isForkReply(currentThreadId: string, resultThreadId: string): boolean {
  return resultThreadId !== currentThreadId
}

export function NotificationDetailPane({
  item,
  isAdmin,
  onBack,
  onClose,
  renderActionLink,
}: NotificationDetailPaneProps) {
  const { locale, t } = useI18n()
  const { timeZone } = useSiteIdentity()
  const invalidate = useInvalidateNotifications()
  const patchReadState = usePatchNotificationReadState()
  const threadQuery = useQuery(
    orpcQuery.account.notifications.thread.queryOptions({ input: { threadId: item.threadId } }),
  )
  const { mutate: markRead } = useMutation(
    orpcQuery.account.notifications.markRead.mutationOptions({
      onSuccess: (data) => patchReadState([item.id], true, data.count),
      onError: onMutationError('admin.toast.markReadFailed', t),
    }),
  )
  const recall = useMutation(
    orpcQuery.admin.notifications.recall.mutationOptions({
      onSuccess: () => {
        void invalidate()
        onBack()
      },
      onError: onMutationError('admin.toast.recallFailed', t),
    }),
  )

  const [recallConfirmOpen, setRecallConfirmOpen] = useState(false)
  const backRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    backRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!item.read) {
      markRead({ ids: [item.id] })
    }
  }, [item.id, item.read, markRead])

  const meta = notificationMeta(item)
  const thread = threadQuery.data
  const now = useNow()

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex items-center gap-2 border-b px-3 py-2 pr-12">
        <Button
          ref={backRef}
          onClick={onBack}
          aria-label={t('notifications.detail.back')}
          variant="ghost"
          size="icon"
          className="size-8"
        >
          <ArrowLeftIcon className="size-4" />
        </Button>
        <span className="text-xs text-muted-foreground">{t(meta.kindLabelId)}</span>
        {isAdmin && item.kind !== 'direct' ? (
          <span className="ml-auto">
            <Button
              onClick={() => setRecallConfirmOpen(true)}
              disabled={recall.isPending}
              variant="destructive-ghost"
              size="xs"
            >
              {recall.isPending ? (
                <Loader2Icon className="size-3.5 animate-spin" />
              ) : (
                <Undo2Icon className="size-3.5" />
              )}
              {t('notifications.detail.recall')}
            </Button>
          </span>
        ) : null}
      </div>
      <AlertDialog open={recallConfirmOpen} onOpenChange={setRecallConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('notifications.detail.recallTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('notifications.detail.recallBody', { title: item.title })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={recall.isPending}
              onClick={() => recall.mutate({ id: item.id })}
            >
              {t('notifications.detail.recall')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <div className="flex-1 overflow-y-auto p-4">
        <div className="flex flex-col gap-1">
          <h3 className="text-base font-semibold">{item.title}</h3>
          <p className="text-xs text-muted-foreground">
            {item.sender === null ? t('notifications.detail.system') : item.sender.name} ·{' '}
            {formatNotificationTime(item.createdAt, { locale, timeZone, now })}
          </p>
        </div>
        {item.actionUrl !== null ? (
          <div className="mt-3">
            <Button
              variant="outline"
              size="sm"
              onClick={onClose}
              render={
                renderActionLink ? renderActionLink(item.actionUrl) : <DefaultActionAnchor href={item.actionUrl} />
              }
            >
              <ExternalLinkIcon className="size-3.5" /> {t('notifications.detail.openAction')}
            </Button>
          </div>
        ) : null}
        {threadQuery.isPending ? (
          <div className="flex justify-center py-10">
            <Loader2Icon className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : threadQuery.isError || thread === undefined ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{t('notifications.detail.loadFailed')}</p>
        ) : (
          <div className="mt-4 flex flex-col gap-3">
            {thread.messages.map((message) => (
              <div key={message.id} className={cn('flex flex-col gap-1', message.mine ? 'items-end' : 'items-start')}>
                <div
                  className={cn(
                    'max-w-[85%] rounded-2xl px-3.5 py-2 text-sm wrap-break-word whitespace-pre-wrap',
                    message.mine ? 'rounded-br-sm bg-primary text-primary-foreground' : 'rounded-bl-sm bg-muted',
                  )}
                >
                  {message.body}
                </div>
                <span className="px-1 text-micro text-muted-foreground/80">
                  {message.mine
                    ? t('notifications.detail.me')
                    : (message.sender?.name ?? t('notifications.detail.system'))}{' '}
                  · {formatNotificationTime(message.createdAt, { locale, timeZone, now })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
      {thread?.canReply ? <ReplyComposer threadId={item.threadId} /> : null}
    </div>
  )
}

const REPLY_HINT_ID = 'notification-reply-shortcut-hint'

function ReplyComposer({ threadId }: { threadId: string }) {
  const { t } = useI18n()
  const [body, setBody] = useState('')
  const invalidate = useInvalidateNotifications()
  const reply = useMutation(
    orpcQuery.account.notifications.reply.mutationOptions({
      onSuccess: (data) => {
        setBody('')
        if (isForkReply(threadId, data.threadId)) {
          toast.success(t('notifications.detail.replyForked'))
        }
        void invalidate()
      },
      onError: onMutationError('admin.toast.replySendFailed', t),
    }),
  )

  const submit = () => {
    const trimmed = body.trim()
    if (trimmed === '' || reply.isPending) {
      return
    }
    reply.mutate({ threadId, body: trimmed })
  }

  return (
    <div className="border-t p-3">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder={t('notifications.detail.replyPlaceholder')}
            aria-label={t('notifications.detail.replyAria')}
            aria-describedby={REPLY_HINT_ID}
            rows={2}
            maxLength={5000}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                event.preventDefault()
                submit()
              }
            }}
            className="min-h-10 resize-none"
          />
        </div>
        <Button
          size="icon"
          onClick={submit}
          disabled={body.trim() === '' || reply.isPending}
          aria-label={t('notifications.detail.sendReply')}
        >
          {reply.isPending ? <Loader2Icon className="size-4 animate-spin" /> : <SendIcon className="size-4" />}
        </Button>
      </div>
      <p id={REPLY_HINT_ID} className="mt-1 px-1 text-micro text-muted-foreground/70">
        {t('notifications.detail.replyHint')}
      </p>
    </div>
  )
}
