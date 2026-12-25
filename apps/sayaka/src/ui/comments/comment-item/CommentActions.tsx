import type { CommentItemWire } from '@kobato/api/contracts/public/comments'

import { formatLocalDate } from '@kobato/api/floor/settings/site-date'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useSiteIdentity } from '@kobato/sdk/document/blog-settings-context'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@kobato/sdk/document/ui/alert-dialog'
import { useMutation } from '@tanstack/react-query'

import { commentFlags } from '@/ui/comments/comment-item/comment-flags'
import { commentFooterButtonClass } from '@/ui/comments/comment-item/presentation'
import { useCommentsActions, useCommentsIdentity } from '@/ui/comments/comments-context'

interface CommentActionsProps {
  comment: CommentItemWire
  onEditAdmin: () => void
  onEditOwn: () => void
}

export function CommentActions({ comment, onEditAdmin, onEditOwn }: CommentActionsProps) {
  const siteIdentity = useSiteIdentity()
  const { t } = useI18n()
  const identity = useCommentsIdentity('CommentActions')
  const actions = useCommentsActions('CommentActions')
  const approve = useMutation({
    ...orpcQuery.admin.comments.approve.mutationOptions(),
    onSuccess: () => actions.onApproved(comment.id),
  })
  const remove = useMutation({
    ...orpcQuery.admin.comments.delete.mutationOptions(),
    onSuccess: () => actions.onDeleted(comment.id),
  })

  const requestDelete = useMutation({
    ...orpcQuery.account.comments.requestDeleteOwn.mutationOptions(),
    onSuccess: (payload) => actions.onEdited(payload.comment),
  })
  const cancelDelete = useMutation({
    ...orpcQuery.account.comments.cancelDeleteOwn.mutationOptions(),
    onSuccess: (payload) => actions.onEdited(payload.comment),
  })

  const flags = commentFlags(comment, identity)
  const showOwnAffordances = flags.isOwnedByCurrentUser && !identity.admin
  const ownEditDisabled = flags.hasPendingDelete || requestDelete.isPending || cancelDelete.isPending
  const deleteToggleDisabled = requestDelete.isPending || cancelDelete.isPending

  const handleReply = () => actions.onReply(Number(comment.id))
  const handleApprove = () => approve.mutate({ commentId: comment.id })
  const handleDelete = () => remove.mutate({ commentId: comment.id })
  const handleRequestDelete = () => requestDelete.mutate({ commentId: comment.id })
  const handleCancelDelete = () => cancelDelete.mutate({ commentId: comment.id })

  return (
    <div className="flex flex-1 items-center gap-2 text-xs text-muted-foreground">
      <time>{formatLocalDate(comment.createAt, 'yyyy-MM-dd HH:mm', siteIdentity)}</time>
      <button
        type="button"
        className={cn(commentFooterButtonClass, 'hover:text-primary')}
        onMouseDown={(event) => event.preventDefault()}
        onClick={handleReply}
      >
        {t('public.comments.reply')}
      </button>
      {(identity.admin || flags.isMine) && (
        <button
          type="button"
          className={cn(commentFooterButtonClass, 'hover:text-destructive')}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onEditAdmin}
        >
          {t('public.comments.edit')}
        </button>
      )}
      {showOwnAffordances && !flags.hasPendingDelete && (
        <button
          type="button"
          className={cn(commentFooterButtonClass, 'hover:text-destructive')}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onEditOwn}
          disabled={ownEditDisabled}
        >
          {t('public.comments.modify')}
        </button>
      )}
      {showOwnAffordances &&
        (flags.hasPendingDelete ? (
          <button
            type="button"
            className={cn(commentFooterButtonClass, 'hover:text-primary')}
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleCancelDelete}
            disabled={deleteToggleDisabled}
          >
            {t('public.comments.withdrawDelete')}
          </button>
        ) : (
          <AlertDialog>
            <AlertDialogTrigger
              render={
                <button
                  type="button"
                  className={cn(commentFooterButtonClass, 'hover:text-destructive')}
                  onMouseDown={(event) => event.preventDefault()}
                  disabled={deleteToggleDisabled}
                >
                  {t('public.comments.requestDelete')}
                </button>
              }
            />
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t('public.comments.requestDeleteTitle')}</AlertDialogTitle>
                <AlertDialogDescription>{t('public.comments.requestDeleteBody')}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t('common.action.cancel')}</AlertDialogCancel>
                <AlertDialogAction onClick={handleRequestDelete}>
                  {t('public.comments.confirmRequest')}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ))}
      {identity.admin && (
        <>
          {comment.isPending && (
            <button
              type="button"
              className={cn(commentFooterButtonClass, 'text-warn')}
              onMouseDown={(event) => event.preventDefault()}
              onClick={handleApprove}
              disabled={approve.isPending}
            >
              {t('public.comments.approve')}
            </button>
          )}
          <AlertDialog>
            <AlertDialogTrigger
              render={
                <button
                  type="button"
                  className={cn(commentFooterButtonClass, 'text-destructive')}
                  onMouseDown={(event) => event.preventDefault()}
                  disabled={remove.isPending}
                >
                  {t('common.action.delete')}
                </button>
              }
            />
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t('public.comments.deleteTitle')}</AlertDialogTitle>
                <AlertDialogDescription>{t('public.comments.deleteBody')}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t('common.action.cancel')}</AlertDialogCancel>
                <AlertDialogAction onClick={handleDelete}>{t('common.action.delete')}</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </div>
  )
}
