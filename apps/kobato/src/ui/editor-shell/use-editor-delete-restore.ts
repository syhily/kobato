import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { NavigateFunction } from 'react-router'

import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { onMutationSuccess } from '@kobato/sdk/document/toast-api-error'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { type ConfirmState } from '@/ui/design/components/ConfirmDialog'

export interface UseEditorDeleteRestoreArgs {
  entity: { id: string; title: string } | undefined
  entityLabelId: UiMessageId
  listPath: string
  deleteFn: (id: string) => Promise<unknown>
  restoreFn: (id: string) => Promise<unknown>
  invalidateList: () => void
  navigate: NavigateFunction
}

export function useEditorDeleteRestore({
  entity,
  entityLabelId,
  listPath,
  deleteFn,
  restoreFn,
  invalidateList,
  navigate,
}: UseEditorDeleteRestoreArgs) {
  const { t } = useI18n()
  const entityLabel = t(entityLabelId)
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)

  const deleteApi = useMutation({
    mutationFn: deleteFn,
    onSuccess: onMutationSuccess(
      'admin.editor.delete.deleted',
      t,
      () => {
        invalidateList()
        void navigate(listPath)
      },
      { entity: entityLabel },
    ),
    onError: (error) => {
      setConfirm({
        title: t('admin.editor.delete.failed'),
        description: error.message,
        actionLabel: t('admin.categories.acknowledge'),
        destructive: false,
        onConfirm: () => undefined,
      })
    },
  })

  const restoreApi = useMutation({
    mutationFn: restoreFn,
    onSuccess: onMutationSuccess(
      'admin.editor.delete.restored',
      t,
      () => {
        invalidateList()
        void navigate(0)
      },
      { entity: entityLabel },
    ),
    onError: (error) => {
      setConfirm({
        title: t('admin.editor.delete.restoreFailed'),
        description: error.message,
        actionLabel: t('admin.categories.acknowledge'),
        destructive: false,
        onConfirm: () => undefined,
      })
    },
  })

  const handleDelete = entity
    ? () =>
        setConfirm({
          title: t('admin.editor.delete.title', { entity: entityLabel, title: entity.title }),
          description: t('admin.editor.delete.body', { entity: entityLabel }),
          actionLabel: t('common.action.delete'),
          destructive: true,
          onConfirm: () => deleteApi.mutate(entity.id),
        })
    : undefined

  const handleRestore = entity ? () => restoreApi.mutate(entity.id) : undefined

  return { confirm, setConfirm, handleDelete, handleRestore }
}
