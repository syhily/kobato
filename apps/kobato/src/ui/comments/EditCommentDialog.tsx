import type { AdminCommentWire as AdminComment } from '@kobato/api/contracts/admin/comments'

import { idStr } from '@kobato/api/floor/utils/id'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { commentBodyPlainText } from '@kobato/sdk/document/comment-body-helpers'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { onMutationError } from '@kobato/sdk/document/toast-api-error'
import { Button } from '@kobato/sdk/document/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kobato/sdk/document/ui/dialog'
import { Label } from '@kobato/sdk/document/ui/label'
import { useMutation, useQuery } from '@tanstack/react-query'
import { SaveIcon, XIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { CommentMarkdownEditor } from '@/ui/design/components/CommentMarkdownEditor'
import { useDialogTarget } from '@/ui/design/lib/use-dialog-target'

export interface EditCommentDialogProps {
  comment: AdminComment | null
  onClose: () => void
  onSaved: (next: { body: string; content: string | null }) => void
}

export function EditCommentDialog({ comment, onClose, onSaved }: EditCommentDialogProps) {
  const { t } = useI18n()
  const [body, setBody] = useState('')
  const [loaded, setLoaded] = useState(false)

  const edit = useDialogTarget(comment, {
    keyOf: (next) => next.id,
    seed: () => {
      setLoaded(false)
      setBody('')
    },
  })

  const [lastRawData, setLastRawData] = useState<typeof rawData>(undefined)

  const rawQuery = useQuery(
    orpcQuery.public.comments.getRaw.queryOptions({
      input: { rid: comment ? idStr(comment.id) : '0' },
      enabled: !!comment,
    }),
  )
  const { data: rawData } = rawQuery

  const editMutation = useMutation({
    ...orpcQuery.admin.comments.edit.mutationOptions(),
    onSuccess: (payload) => onSaved({ body: payload.comment.body, content: payload.comment.content }),
    onError: onMutationError('admin.toast.commentSaveFailed', t),
  })

  if (rawData !== lastRawData) {
    setLastRawData(rawData)
    if (comment && rawData) {
      setBody(rawData.body)
      setLoaded(true)
    }
  }

  const open = edit.open
  const submitting = editMutation.isPending

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('admin.comments.edit.title')}</DialogTitle>
          <DialogDescription>{t('admin.comments.edit.description')}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!comment) {
              return
            }
            if (commentBodyPlainText(body).trim() === '') {
              toast.error(t('admin.comments.edit.empty'))
              return
            }
            editMutation.mutate({ commentId: idStr(comment.id), body })
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-comment-content">{t('admin.comments.edit.content')}</Label>
            {rawQuery.isError ? (
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm text-destructive">{t('admin.comments.edit.loadFailed')}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void rawQuery.refetch()}>
                  {t('common.action.retry')}
                </Button>
              </div>
            ) : (
              <CommentMarkdownEditor
                id="edit-comment-content"
                value={body}
                onChange={setBody}
                disabled={!loaded || submitting}
                ariaLabel={t('admin.comments.edit.content')}
              />
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onMouseDown={(event) => event.preventDefault()} onClick={onClose}>
              <XIcon data-icon /> {t('common.action.cancel')}
            </Button>
            <Button type="submit" disabled={submitting || !loaded} onMouseDown={(event) => event.preventDefault()}>
              <SaveIcon data-icon /> {submitting ? t('admin.my.edit.saving') : t('common.action.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
