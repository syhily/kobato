import type { CommentItemWire } from '@kobato/api/contracts/public/comments'

import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { commentBodyPlainText } from '@kobato/sdk/document/comment-body-helpers'
import { CommentMarkdownEditor } from '@kobato/sdk/document/CommentMarkdownEditor'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { useCommentsActions } from '@/ui/comments/comments-context'
import { PublicButton } from '@/ui/design/components/PublicButton'

interface InlineOwnEditFormProps {
  comment: CommentItemWire
  onCancel: () => void
  onSaved: () => void
}

export function InlineOwnEditForm({ comment, onCancel, onSaved }: InlineOwnEditFormProps) {
  const { t } = useI18n()
  const actions = useCommentsActions('InlineOwnEditForm')
  const updateOwn = useMutation({
    ...orpcQuery.account.comments.updateOwn.mutationOptions(),
    onSuccess: (payload) => {
      actions.onEdited(payload.comment)
      onSaved()
    },
  })
  const [body, setBody] = useState(comment.body)

  const submitting = updateOwn.isPending

  const handleSave = () => {
    if (commentBodyPlainText(body).trim() === '') {
      return
    }
    updateOwn.mutate({ commentId: comment.id, body })
  }

  return (
    <div className="mt-2 block w-full">
      <CommentMarkdownEditor
        focusOnMount
        value={body}
        onChange={setBody}
        disabled={submitting}
        ariaLabel={t('public.comments.editorLabel')}
      />
      <div className="mt-2 flex justify-end gap-2">
        <Button
          variant="default"
          onMouseDown={(event) => event.preventDefault()}
          onClick={handleSave}
          disabled={submitting}
        >
          {submitting ? t('common.state.saving') : t('common.action.save')}
        </Button>
        <PublicButton
          tone="surface"
          onMouseDown={(event) => event.preventDefault()}
          onClick={onCancel}
          disabled={submitting}
        >
          {t('common.action.cancel')}
        </PublicButton>
      </div>
    </div>
  )
}
