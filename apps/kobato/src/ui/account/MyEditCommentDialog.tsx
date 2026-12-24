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
import { useMutation } from '@tanstack/react-query'
import { SaveIcon, XIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { CommentMarkdownEditor } from '@/ui/design/components/CommentMarkdownEditor'
import { useDialogTarget } from '@/ui/design/lib/use-dialog-target'

export interface MyEditCommentDialogProps {
  target: { id: string; body: string } | null
  onClose: () => void
  onSaved: () => void
}

export function MyEditCommentDialog({ target, onClose, onSaved }: MyEditCommentDialogProps) {
  const { t } = useI18n()
  const [body, setBody] = useState('')

  const edit = useDialogTarget(target, {
    keyOf: (next) => next.id,
    seed: (next) => setBody(next?.body ?? ''),
  })

  const update = useMutation({
    ...orpcQuery.public.comments.updateOwn.mutationOptions(),
    onSuccess: () => onSaved(),
    onError: onMutationError('admin.toast.commentSaveFailed', t),
  })

  const open = edit.open
  const submitting = update.isPending

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('admin.my.edit.title')}</DialogTitle>
          <DialogDescription>{t('admin.my.edit.description')}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!target) {
              return
            }
            if (commentBodyPlainText(body).trim() === '') {
              toast.error(t('admin.my.edit.empty'))
              return
            }
            update.mutate({ commentId: target.id, body })
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="my-edit-comment-content">{t('admin.my.edit.content')}</Label>
            <CommentMarkdownEditor
              id="my-edit-comment-content"
              value={body}
              onChange={setBody}
              disabled={submitting}
              ariaLabel={t('admin.my.edit.content')}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onMouseDown={(event) => event.preventDefault()} onClick={onClose}>
              <XIcon data-icon /> {t('common.action.cancel')}
            </Button>
            <Button type="submit" disabled={submitting} onMouseDown={(event) => event.preventDefault()}>
              <SaveIcon data-icon /> {submitting ? t('admin.my.edit.saving') : t('common.action.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
