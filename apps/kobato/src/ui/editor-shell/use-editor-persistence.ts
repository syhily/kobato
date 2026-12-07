import type { SaveBodyOutput } from '@kobato/api/contracts/admin/revision'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'

import { areLexicalEditorStatesEquivalent } from '@kobato/document/headless/equivalence'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { useMutation } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'

import type { AutosaveFlushOutcome } from '@/ui/editor-shell/drafts/use-autosave'
import type { EditorSaveCoreState } from '@/ui/editor-shell/editor-shell-save-core'
import type {
  ConflictFreezeSource,
  EditorMetaShape,
  EntityLike,
  UseEditorPersistenceArgs,
} from '@/ui/editor-shell/editor-shell-types'

import { useAutosave } from '@/ui/editor-shell/drafts/use-autosave'
import { useLocalDraft } from '@/ui/editor-shell/drafts/use-local-draft'
import { deriveBannerSlug } from '@/ui/editor-shell/editor-shell-derived'
import { createEditorSaveCore } from '@/ui/editor-shell/editor-shell-save-core'
import { errorMessageOf } from '@/ui/editor-shell/editor-shell-status'
import { useConflictLatch } from '@/ui/editor-shell/use-conflict-latch'

export function useEditorPersistence<
  TMeta extends EditorMetaShape,
  TEntity extends EntityLike,
  TUpsertMetaInput = Record<string, unknown>,
>(args: UseEditorPersistenceArgs<TMeta, TEntity, TUpsertMetaInput>) {
  const { t } = useI18n()
  const { detail, draft, localDraftConfig, mutations, metaDraftFromEntity, notifications, routing, createDraft } = args
  const { meta, body, initialBody } = draft
  const { upsertMetaFn, saveDraftFn, publishFn, unpublishFn, buildUpsertMetaPayload, directSaveDraft } = mutations
  const { applyServerMeta, markMetaPublished, replaceBody } = notifications
  const { editPath, navigate } = routing
  const isEditing = detail !== undefined

  const [core] = useState(() =>
    createEditorSaveCore<TMeta, TEntity>({
      detail,
      metaDraftFromEntity,
      notifications: { applyServerMeta, markMetaPublished },
    }),
  )
  const [saveState, setSaveState] = useState<EditorSaveCoreState>(() => core.state)
  useEffect(() => core.subscribe(setSaveState), [core, setSaveState])

  const { loadedDraft: loadedLocalDraft, clearDraft: clearLocalDraft } = useLocalDraft(localDraftConfig, {
    entityId: isEditing ? detail.entity.id : null,
    clientRevisionToken: saveState.expectedToken,
    body,
    disabled: !isEditing,
  })

  const { conflict, resolveConflict } = useConflictLatch({ loadedLocalDraft, initialBody })

  const freeze: ConflictFreezeSource | null = conflict !== null ? 'local' : saveState.serverConflicted ? 'server' : null

  const [openingBaseline] = useState<LexicalEditorState | null>(() => (isEditing ? body : null))

  const bannerSlug = useCallback(
    () => deriveBannerSlug({ draftSlug: meta.slug, entitySlug: detail?.entity.slug ?? null }),
    [meta.slug, detail],
  )

  const flushAutosave = useCallback(
    async (snapshot: LexicalEditorState): Promise<AutosaveFlushOutcome> => {
      if (!isEditing || !detail) {
        return 'saved'
      }
      try {
        const result = await directSaveDraft({
          id: detail.entity.id,
          body: snapshot,
          expectedClientRevisionToken: core.state.expectedToken,
        })
        const verdict = core.noteBodySaved(result, new Date(), bannerSlug())
        return verdict.kind === 'conflict' ? 'conflict' : 'saved'
      } catch (error) {
        throw new Error(errorMessageOf(error, t('admin.editor.persist.saveFailed')), {
          cause: error,
        })
      }
    },
    [isEditing, detail, core, directSaveDraft, bannerSlug, t],
  )

  const upsertMetaMutation = useMutation({
    mutationFn: upsertMetaFn,
    onSuccess: (saved) => core.noteMetaSaved(saved),
    onError: (error) => core.failSave(error, t('admin.editor.persist.saveFailed')),
  })
  const saveDraftMutation = useMutation({
    mutationFn: saveDraftFn,
    onSuccess: (payload) => core.noteBodySaved(payload, new Date(), bannerSlug()),
    onError: (error) => core.failSave(error, t('admin.editor.persist.saveFailed')),
  })
  const publishMutation = useMutation({
    mutationFn: publishFn,
    onSuccess: (payload) => core.notePublishSaved(payload, new Date(), bannerSlug()),
    onError: (error) => core.failPublish(error, t('admin.editor.persist.saveFailed')),
  })
  const unpublishMutation = useMutation({
    mutationFn: unpublishFn,
    onSuccess: (saved) => core.noteUnpublishSaved(saved),
    onError: (error) => core.failSave(error, t('admin.editor.persist.saveFailed')),
  })

  const isSubmittingAny =
    upsertMetaMutation.isPending ||
    saveDraftMutation.isPending ||
    publishMutation.isPending ||
    unpublishMutation.isPending

  const { setBaseline } = useAutosave({
    body,
    enabled: isEditing && freeze === null && !isSubmittingAny,
    flush: flushAutosave,
    initialBaseline: openingBaseline,
    onStatusChange: (autosaveStatus) => core.noteAutosaveStatus(autosaveStatus),
  })
  useEffect(() => {
    core.bindAutosaveBaselineAdvance(setBaseline)
  }, [core, setBaseline])

  const persistCreate = useCallback(async () => {
    if (isEditing || core.state.isCreating) {
      return
    }
    const { publishedAt } = core.beginCreate({ pickerPublishedAt: meta.publishedAt })

    let savedEntity: TEntity
    try {
      savedEntity = await upsertMetaMutation.mutateAsync(buildUpsertMetaPayload({ meta, publishedAt }))
    } catch (error) {
      core.failSave(error, t('admin.editor.persist.saveFailed'))
      return
    }

    let draftResult: SaveBodyOutput
    try {
      draftResult = await directSaveDraft({
        id: savedEntity.id,
        body,
        expectedClientRevisionToken: null,
      })
    } catch (error) {
      core.failSave(error, t('admin.editor.persist.saveBodyFailed'))
      void navigate(editPath(savedEntity.id), { replace: true })
      return
    }
    const verdict = core.noteBodySaved(draftResult, new Date(), bannerSlug())
    if (verdict.kind === 'conflict') {
      void navigate(editPath(savedEntity.id), { replace: true })
      return
    }

    createDraft.migrateToEditKey(savedEntity.id, verdict.revision.clientRevisionToken, body)
    void navigate(editPath(savedEntity.id), { replace: true })
  }, [
    isEditing,
    core,
    meta,
    upsertMetaMutation,
    buildUpsertMetaPayload,
    t,
    body,
    directSaveDraft,
    bannerSlug,
    createDraft,
    editPath,
    navigate,
  ])

  const persistSave = useCallback(() => {
    if (!isEditing || !detail) {
      return
    }
    const plan = core.beginDraftSave({ pickerPublishedAt: meta.publishedAt, body, now: Date.now() })
    upsertMetaMutation.mutate(buildUpsertMetaPayload({ meta, id: detail.entity.id, publishedAt: plan.publishedAt }))
    if (plan.bodyDiverged) {
      saveDraftMutation.mutate({
        id: detail.entity.id,
        body,
        expectedClientRevisionToken: core.state.expectedToken,
      })
    }
  }, [isEditing, detail, core, meta, body, upsertMetaMutation, saveDraftMutation, buildUpsertMetaPayload])

  const persistPublish = useCallback(() => {
    if (!isEditing || !detail) {
      core.noteStatusError(t('admin.editor.persist.saveMetaFirst'))
      return
    }
    const plan = core.beginPublish({ pickerPublishedAt: meta.publishedAt, body, nowIso: new Date().toISOString() })
    publishMutation.mutate({
      id: detail.entity.id,
      body,
      expectedClientRevisionToken: core.state.expectedToken,
      ...(plan.publishedAtField !== undefined ? { publishedAt: plan.publishedAtField } : {}),
    })
  }, [isEditing, detail, core, t, meta.publishedAt, body, publishMutation])

  const persistUnpublish = useCallback(() => {
    if (!isEditing || !detail) {
      return
    }
    core.beginSave()
    unpublishMutation.mutate({ id: detail.entity.id })
  }, [isEditing, detail, core, unpublishMutation])

  const adoptLocalDraft = useCallback(async () => {
    if (conflict === null || !isEditing || !detail) {
      return
    }
    replaceBody(conflict.localBody, `${detail.entity.id}:adopt-local:${Date.now()}`)
    resolveConflict()
    core.beginSave()
    try {
      const result = await directSaveDraft({
        id: detail.entity.id,
        body: conflict.localBody,
        expectedClientRevisionToken: core.state.expectedToken,
        force: true,
      })
      const verdict = core.noteBodySaved(result, new Date(), bannerSlug())
      if (verdict.kind === 'saved') {
        setBaseline(conflict.localBody)
      }
    } catch (error) {
      core.noteStatusError(errorMessageOf(error, t('admin.editor.persist.saveFailed')))
    }
  }, [conflict, isEditing, detail, replaceBody, resolveConflict, core, directSaveDraft, bannerSlug, setBaseline, t])

  const adoptServerVersion = useCallback(() => {
    replaceBody(initialBody, `${detail?.entity.id ?? 'new'}:adopt-server:${Date.now()}`)
    core.adoptServerBody(initialBody)
    clearLocalDraft()
    resolveConflict()
  }, [initialBody, detail, replaceBody, core, clearLocalDraft, resolveConflict])

  const adoptRevisionFromHistory = useCallback(
    (revision: { body: LexicalEditorState; revisionNo: number }) => {
      if (!isEditing || !detail) {
        return
      }
      replaceBody(revision.body, `${detail.entity.id}:adopt-revision:${revision.revisionNo}:${Date.now()}`)
      core.noteRevisionLoaded(t('admin.editor.persist.revisionLoaded', { revision: revision.revisionNo }))
    },
    [isEditing, detail, replaceBody, core, t],
  )

  const dismissPreviewBanner = useCallback(() => core.dismissBanner(), [core])

  const isPending = isSubmittingAny || saveState.isCreating
  const isSavingDraft = upsertMetaMutation.isPending || saveDraftMutation.isPending
  const isPublishing = publishMutation.isPending
  const isUnpublishing = unpublishMutation.isPending
  const isBodyDirty = !areLexicalEditorStatesEquivalent(body, saveState.lastSavedBody)

  return {
    status: saveState.status,
    displaySaveAtMs: saveState.displaySaveAtMs,
    isBodyDirty,
    previewBanner: saveState.banner,
    dismissPreviewBanner,
    isPending,
    isSavingDraft,
    isPublishing,
    isUnpublishing,
    isCreating: saveState.isCreating,
    persistCreate,
    persistSave,
    persistPublish,
    persistUnpublish,
    expectedToken: saveState.expectedToken,
    latestRevision: saveState.latestRevision,
    publishedRevision: saveState.publishedRevision,
    conflict,
    adoptLocalDraft,
    adoptServerVersion,
    adoptRevisionFromHistory,
  }
}
