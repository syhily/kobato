import type { AdminCommentWire as AdminComment } from '@kobato/api/contracts/admin/comments'

import { idStr } from '@kobato/api/floor/utils/id'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { commentBodyPlainText } from '@kobato/sdk/document/comment-body-helpers'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { onMutationError } from '@kobato/sdk/document/toast-api-error'
import { useMutation } from '@tanstack/react-query'
import { SendIcon, XIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/ui/design/components/button'
import { CommentMarkdownEditor } from '@/ui/design/components/CommentMarkdownEditor'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/ui/design/components/dialog'
import { Label } from '@/ui/design/components/label'

export interface ReplyCommentDialogProps {
  comment: AdminComment | null
  authorName: string
  authorEmail: string
  onClose: () => void
  onReplied: () => void
}

export function ReplyCommentDialog({ comment, authorName, authorEmail, onClose, onReplied }: ReplyCommentDialogProps) {
  const { t } = useI18n()
  const mutation = useMutation({
    ...orpcQuery.public.comments.replyComment.mutationOptions(),
    onSuccess: () => {
      onReplied()
    },
    onError: onMutationError('admin.toast.replySendFailed', t),
  })
  const [body, setBody] = useState('')
  const [lastCommentId, setLastCommentId] = useState(comment?.id)
  if (comment?.id !== lastCommentId) {
    setLastCommentId(comment?.id)
    setBody('')
  }

  const open = comment !== null
  const submitting = mutation.isPending

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('admin.comments.reply.title')}</DialogTitle>
          <DialogDescription>
            {t('admin.comments.reply.description', { name: authorName, author: comment?.name ?? '' })}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!comment) {
              return
            }
            if (commentBodyPlainText(body).trim() === '') {
              toast.error(t('admin.comments.reply.empty'))
              return
            }
            if (!authorEmail) {
              toast.error(t('admin.comments.reply.noEmail'))
              return
            }
            if (!comment.pagePublicId) {
              toast.error(t('admin.comments.reply.noPage'))
              return
            }
            mutation.mutate({
              page_key: comment.pagePublicId,
              name: authorName,
              email: authorEmail,
              body,
              rid: Number.parseInt(idStr(comment.id), 10),
            })
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="reply-comment-content">{t('admin.comments.reply.content')}</Label>
            <CommentMarkdownEditor
              id="reply-comment-content"
              value={body}
              onChange={setBody}
              disabled={submitting}
              ariaLabel={t('admin.comments.reply.content')}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onMouseDown={(event) => event.preventDefault()} onClick={onClose}>
              <XIcon data-icon /> {t('common.action.cancel')}
            </Button>
            <Button type="submit" disabled={submitting} onMouseDown={(event) => event.preventDefault()}>
              <SendIcon data-icon /> {submitting ? t('admin.comments.reply.sending') : t('admin.comments.reply.send')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
