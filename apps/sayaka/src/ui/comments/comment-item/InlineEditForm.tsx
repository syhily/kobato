import type { CommentItemWire } from '@kobato/api/contracts/public/comments'

import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { commentBodyPlainText } from '@kobato/sdk/document/comment-body-helpers'
import { CommentMarkdownEditor } from '@kobato/sdk/document/CommentMarkdownEditor'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { useCommentsActions, useCommentsIdentity } from '@/ui/comments/comments-context'
import { PublicButton } from '@/ui/design/components/PublicButton'

interface InlineEditFormProps {
  comment: CommentItemWire
  onCancel: () => void
  onSaved: (comment: CommentItemWire) => void
}

export function InlineEditForm({ comment, onCancel, onSaved }: InlineEditFormProps) {
  const { t } = useI18n()
  const actions = useCommentsActions('InlineEditForm')
  const identity = useCommentsIdentity('InlineEditForm')
  const onSuccess = (payload: { comment: CommentItemWire }) => {
    actions.onEdited(payload.comment)
    onSaved(payload.comment)
  }
  const adminEdit = useMutation({
    ...orpcQuery.admin.comments.edit.mutationOptions(),
    onSuccess,
  })
  const ownEdit = useMutation({
    ...orpcQuery.public.comments.edit.mutationOptions(),
    onSuccess,
  })
  const [body, setBody] = useState(comment.body)

  const saving = identity.admin ? adminEdit.isPending : ownEdit.isPending

  const handleSave = () => {
    if (commentBodyPlainText(body).trim() === '') {
      return
    }
    if (identity.admin) {
      adminEdit.mutate({ commentId: comment.id, body })
    } else {
      ownEdit.mutate({ rid: comment.id, body })
    }
  }

  return (
    <div className="mt-2 block w-full">
      <CommentMarkdownEditor
        focusOnMount
        value={body}
        onChange={setBody}
        disabled={saving}
        ariaLabel={t('public.comments.editorLabel')}
      />
      <div className="mt-2 flex justify-end gap-2">
        <Button
          variant="default"
          onMouseDown={(event) => event.preventDefault()}
          onClick={handleSave}
          disabled={saving}
        >
          {saving ? t('common.state.saving') : t('common.action.save')}
        </Button>
        <PublicButton
          tone="surface"
          onMouseDown={(event) => event.preventDefault()}
          onClick={onCancel}
          disabled={saving}
        >
          {t('common.action.cancel')}
        </PublicButton>
      </div>
    </div>
  )
}
