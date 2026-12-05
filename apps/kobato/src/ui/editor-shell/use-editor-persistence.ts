import type { SaveBodyOutput } from '@kobato/api/contracts/admin/revision'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'

import { EMPTY_LEXICAL_EDITOR_STATE } from '@kobato/api/floor/lexical/schema'
import { areLexicalEditorStatesEquivalent } from '@kobato/document/headless/equivalence'
import { useMutation } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'

import type {
  ConflictFreezeSource,
  EditorShellLocalConflict,
  EditorShellStatus,
  EntityLike,
  RevisionLike,
  UseEditorPersistenceArgs,
} from '@/ui/editor-shell/editor-shell-types'

import { useI18n } from '@/ui/design/lib/I18nProvider'
import { useAutosave, type AutosaveFlushOutcome, type AutosaveStatus } from '@/ui/editor-shell/drafts/use-autosave'
import { useLocalDraft, type StoredDraft } from '@/ui/editor-shell/drafts/use-local-draft'
import {
  armBannerLegs,
  settleBannerLeg,
  type ActionBannerKind,
  type ActionBannerState,
  type PendingBannerLegs,
} from '@/ui/editor-shell/editor-shell-banner'
import { deriveBaselineRevision, deriveBaselineUpdatedAtMs } from '@/ui/editor-shell/editor-shell-derived'
import {
  planBodySave,
  planCreatePublishedAt,
  planDraftSave,
  planPublish,
  verdictBodySave,
  type SaveBodyVerdict,
} from '@/ui/editor-shell/editor-shell-persist-plan'
import { reduceStatus, errorMessageOf } from '@/ui/editor-shell/editor-shell-status'

function useConflictLatch(args: {
  loadedLocalDraft: StoredDraft<LexicalEditorState> | null
  initialBody: LexicalEditorState
}): { conflict: EditorShellLocalConflict | null; resolveConflict: () => void } {
  const { loadedLocalDraft, initialBody } = args
  const [conflict, setConflict] = useState<EditorShellLocalConflict | null>(null)
  const [conflictResolved, setConflictResolved] = useState(false)
  const [lastConflictCheck, setLastConflictCheck] = useState({
    loadedLocalDraft,
    initialBody,
    conflictResolved,
  })
  if (
    lastConflictCheck.loadedLocalDraft !== loadedLocalDraft ||
    lastConflictCheck.initialBody !== initialBody ||
    lastConflictCheck.conflictResolved !== conflictResolved
  ) {
    setLastConflictCheck({ loadedLocalDraft, initialBody, conflictResolved })
    if (
      !conflictResolved &&
      loadedLocalDraft !== null &&
      !areLexicalEditorStatesEquivalent(loadedLocalDraft.body, initialBody)
    ) {
      setConflict({ localBody: loadedLocalDraft.body, localSavedAt: loadedLocalDraft.savedAt })
    }
  }

  const resolveConflict = useCallback(() => {
    setConflict(null)
    setConflictResolved(true)
  }, [])

  return { conflict, resolveConflict }
}

export function useEditorPersistence<
  TMeta extends { title: string; slug: string; published: boolean; publishedAt: string },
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

  const [status, setStatus] = useState<EditorShellStatus>({ kind: 'idle' })
  const [displaySaveAtMs, setDisplaySaveAtMs] = useState<number | null>(() => deriveBaselineUpdatedAtMs(detail))
  const [lastSavedBody, setLastSavedBody] = useState<LexicalEditorState>(
    () => deriveBaselineRevision(detail)?.body ?? EMPTY_LEXICAL_EDITOR_STATE,
  )
  const [serverPublishedAtIso, setServerPublishedAtIso] = useState<string | null>(detail?.entity.publishedAt ?? null)

  const [banner, setBanner] = useState<ActionBannerState | null>(null)
  const pendingBannerLegsRef = useRef<PendingBannerLegs | null>(null)
  const beginActionBanner = useCallback((kind: ActionBannerKind, legs: number) => {
    pendingBannerLegsRef.current = armBannerLegs(kind, legs)
  }, [])
  const noteActionLegSucceeded = useCallback((slug: string) => {
    const settled = settleBannerLeg(pendingBannerLegsRef.current, slug)
    pendingBannerLegsRef.current = settled.pending
    if (settled.banner !== null) {
      setBanner(settled.banner)
    }
  }, [])
  const cancelActionBanner = useCallback(() => {
    pendingBannerLegsRef.current = null
  }, [])
  const dismissPreviewBanner = useCallback(() => setBanner(null), [])

  const [expectedToken, setExpectedToken] = useState<string | null>(
    () => deriveBaselineRevision(detail)?.clientRevisionToken ?? null,
  )
  const [latestRevision, setLatestRevision] = useState<RevisionLike | null>(() => detail?.latestRevision ?? null)
  const [publishedRevision, setPublishedRevision] = useState<RevisionLike | null>(
    () => detail?.publishedRevision ?? null,
  )
  const [serverConflicted, setServerConflicted] = useState(false)

  const updateAfterSave = useCallback((revision: RevisionLike) => {
    setServerConflicted(false)
    setExpectedToken(revision.clientRevisionToken)
    setLatestRevision(revision)
    if (revision.status === 'published') {
      setPublishedRevision(revision)
    }
  }, [])

  const noteServerConflict = useCallback(() => setServerConflicted(true), [])

  const { loadedDraft: loadedLocalDraft, clearDraft: clearLocalDraft } = useLocalDraft(localDraftConfig, {
    entityId: isEditing ? detail.entity.id : null,
    clientRevisionToken: expectedToken,
    body,
    disabled: !isEditing,
  })

  const { conflict, resolveConflict } = useConflictLatch({ loadedLocalDraft, initialBody })

  const freeze: ConflictFreezeSource | null = conflict !== null ? 'local' : serverConflicted ? 'server' : null

  const manualSaveBodyRef = useRef<LexicalEditorState | null>(null)
  const publishedAtBeforePublishRef = useRef<string | null>(null)
  const bodySavedRef = useRef<(payload: SaveBodyOutput) => SaveBodyVerdict>(() => {
    throw new Error('the body-saved verdict was read before the hook synced it')
  })

  const [isCreating, setIsCreating] = useState(false)

  const flushAutosave = useCallback(
    async (snapshot: LexicalEditorState): Promise<AutosaveFlushOutcome> => {
      if (!isEditing || !detail) {
        return 'saved'
      }
      try {
        const result = await directSaveDraft({
          id: detail.entity.id,
          body: snapshot,
          expectedClientRevisionToken: expectedToken,
        })
        const verdict = bodySavedRef.current(result)
        return verdict.kind === 'conflict' ? 'conflict' : 'saved'
      } catch (error) {
        throw new Error(errorMessageOf(error, t('admin.editor.persist.saveFailed')), {
          cause: error,
        })
      }
    },
    [isEditing, detail, expectedToken, directSaveDraft, t],
  )

  const [openingBaseline] = useState<LexicalEditorState | null>(() => (isEditing ? body : null))

  const noteError = useCallback(
    (error: unknown) => {
      manualSaveBodyRef.current = null
      setStatus({ kind: 'error', message: errorMessageOf(error, t('admin.editor.persist.saveFailed')) })
      cancelActionBanner()
    },
    [cancelActionBanner, t],
  )

  const noteEntitySaved = useCallback(
    (saved: TEntity, afterSaved: () => void) => {
      setStatus((prev) => reduceStatus(prev, { kind: 'saved', at: new Date() }))
      applyServerMeta(metaDraftFromEntity(saved))
      setServerPublishedAtIso(saved.publishedAt)
      const saveMs = Date.parse(saved.updatedAt)
      if (!Number.isNaN(saveMs)) {
        setDisplaySaveAtMs(saveMs)
      }
      afterSaved()
    },
    [applyServerMeta, metaDraftFromEntity],
  )

  const noteMetaSaved = useCallback(
    (saved: TEntity) => noteEntitySaved(saved, () => noteActionLegSucceeded(saved.slug)),
    [noteEntitySaved, noteActionLegSucceeded],
  )

  const noteUnpublishSaved = useCallback(
    (saved: TEntity) => noteEntitySaved(saved, dismissPreviewBanner),
    [noteEntitySaved, dismissPreviewBanner],
  )

  const upsertMetaMutation = useMutation({
    mutationFn: upsertMetaFn,
    onSuccess: (saved) => noteMetaSaved(saved),
    onError: (error) => noteError(error),
  })
  const saveDraftMutation = useMutation({
    mutationFn: saveDraftFn,
    onSuccess: (payload) => bodySavedRef.current(payload),
    onError: (error) => noteError(error),
  })
  const publishMutation = useMutation({
    mutationFn: publishFn,
    onSuccess: (payload) => {
      bodySavedRef.current(payload)
      if (payload.status === 'saved') {
        markMetaPublished()
      }
    },
    onError: (error) => {
      setServerPublishedAtIso(publishedAtBeforePublishRef.current)
      noteError(error)
    },
  })
  const unpublishMutation = useMutation({
    mutationFn: unpublishFn,
    onSuccess: (saved) => noteUnpublishSaved(saved),
    onError: (error) => noteError(error),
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
    onStatusChange: (autosaveStatus: AutosaveStatus) => {
      if (autosaveStatus.kind === 'saving') {
        setStatus({ kind: 'saving' })
      } else if (autosaveStatus.kind === 'saved') {
        setStatus((prev) => reduceStatus(prev, { kind: 'saved', at: new Date(autosaveStatus.at) }))
      } else if (autosaveStatus.kind === 'retrying') {
        setStatus({ kind: 'error', message: autosaveStatus.message })
      }
    },
  })

  const noteBodySaved = useCallback(
    (payload: SaveBodyOutput): SaveBodyVerdict => {
      const plan = planBodySave(payload, manualSaveBodyRef.current, new Date())
      if (plan.kind === 'conflict') {
        manualSaveBodyRef.current = null
        noteServerConflict()
        setStatus({ kind: 'conflict', expectedToken: plan.expectedToken })
        cancelActionBanner()
        return { kind: 'conflict', expectedToken: plan.expectedToken }
      }
      if (plan.consumePendingSnapshot && manualSaveBodyRef.current !== null) {
        setBaseline(manualSaveBodyRef.current)
      }
      manualSaveBodyRef.current = null
      setStatus(plan.status)
      const saveMs = Date.parse(plan.revision.updatedAt)
      if (!Number.isNaN(saveMs)) {
        setDisplaySaveAtMs(saveMs)
      }
      noteActionLegSucceeded(meta.slug.trim() === '' ? (detail?.entity.slug ?? '') : meta.slug.trim())
      updateAfterSave(plan.revision)
      setLastSavedBody(plan.revision.body)
      return verdictBodySave(payload)
    },
    [meta.slug, detail, cancelActionBanner, noteActionLegSucceeded, updateAfterSave, noteServerConflict, setBaseline],
  )

  useEffect(() => {
    bodySavedRef.current = noteBodySaved
  })

  const persistCreate = useCallback(async () => {
    if (isEditing || isCreating) {
      return
    }
    setIsCreating(true)
    setStatus({ kind: 'saving' })

    const publishedAt = planCreatePublishedAt(meta.publishedAt)
    let savedEntity: TEntity
    try {
      savedEntity = await upsertMetaMutation.mutateAsync(buildUpsertMetaPayload({ meta, publishedAt }))
    } catch (error) {
      setStatus({
        kind: 'error',
        message: errorMessageOf(error, t('admin.editor.persist.saveFailed')),
      })
      setIsCreating(false)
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
      setStatus({
        kind: 'error',
        message: errorMessageOf(error, t('admin.editor.persist.saveBodyFailed')),
      })
      setIsCreating(false)
      void navigate(editPath(savedEntity.id), { replace: true })
      return
    }
    const verdict = bodySavedRef.current(draftResult)
    if (verdict.kind === 'conflict') {
      setIsCreating(false)
      void navigate(editPath(savedEntity.id), { replace: true })
      return
    }

    createDraft.migrateToEditKey(savedEntity.id, verdict.revision.clientRevisionToken, body)
    setIsCreating(false)
    void navigate(editPath(savedEntity.id), { replace: true })
  }, [
    isEditing,
    isCreating,
    meta,
    body,
    upsertMetaMutation,
    directSaveDraft,
    createDraft,
    buildUpsertMetaPayload,
    editPath,
    navigate,
    t,
  ])

  const persistSave = useCallback(() => {
    if (!isEditing || !detail) {
      return
    }
    setStatus({ kind: 'saving' })
    const plan = planDraftSave({
      pickerPublishedAt: meta.publishedAt,
      serverPublishedAtIso,
      now: Date.now(),
      body,
      lastSavedBody,
    })
    beginActionBanner('draft', plan.bannerLegs)
    upsertMetaMutation.mutate(buildUpsertMetaPayload({ meta, id: detail.entity.id, publishedAt: plan.publishedAt }))
    if (plan.bodyDiverged) {
      manualSaveBodyRef.current = body
      saveDraftMutation.mutate({
        id: detail.entity.id,
        body,
        expectedClientRevisionToken: expectedToken,
      })
    }
  }, [
    isEditing,
    detail,
    meta,
    body,
    expectedToken,
    serverPublishedAtIso,
    upsertMetaMutation,
    saveDraftMutation,
    buildUpsertMetaPayload,
    beginActionBanner,
    lastSavedBody,
  ])

  const persistPublish = useCallback(() => {
    if (!isEditing || !detail) {
      setStatus({ kind: 'error', message: t('admin.editor.persist.saveMetaFirst') })
      return
    }
    setStatus({ kind: 'saving' })
    const plan = planPublish({ pickerPublishedAt: meta.publishedAt, nowIso: new Date().toISOString() })
    beginActionBanner('published', 1)
    manualSaveBodyRef.current = body
    publishMutation.mutate({
      id: detail.entity.id,
      body,
      expectedClientRevisionToken: expectedToken,
      ...(plan.publishedAtField !== undefined ? { publishedAt: plan.publishedAtField } : {}),
    })
    publishedAtBeforePublishRef.current = serverPublishedAtIso
    setServerPublishedAtIso(plan.optimisticServerPublishedAtIso)
  }, [
    isEditing,
    detail,
    body,
    expectedToken,
    meta.publishedAt,
    serverPublishedAtIso,
    publishMutation,
    beginActionBanner,
    t,
  ])

  const persistUnpublish = useCallback(() => {
    if (!isEditing || !detail) {
      return
    }
    setStatus({ kind: 'saving' })
    unpublishMutation.mutate({ id: detail.entity.id })
  }, [isEditing, detail, unpublishMutation])

  const adoptLocalDraft = useCallback(async () => {
    if (conflict === null || !isEditing || !detail) {
      return
    }
    replaceBody(conflict.localBody, `${detail.entity.id}:adopt-local:${Date.now()}`)
    resolveConflict()
    setStatus({ kind: 'saving' })
    try {
      const result = await directSaveDraft({
        id: detail.entity.id,
        body: conflict.localBody,
        expectedClientRevisionToken: expectedToken,
        force: true,
      })
      const verdict = bodySavedRef.current(result)
      if (verdict.kind === 'saved') {
        setBaseline(conflict.localBody)
      }
    } catch (error) {
      setStatus({
        kind: 'error',
        message: errorMessageOf(error, t('admin.editor.persist.saveFailed')),
      })
    }
  }, [conflict, isEditing, detail, expectedToken, directSaveDraft, setBaseline, replaceBody, resolveConflict, t])

  const adoptServerVersion = useCallback(() => {
    replaceBody(initialBody, `${detail?.entity.id ?? 'new'}:adopt-server:${Date.now()}`)
    setLastSavedBody(initialBody)
    clearLocalDraft()
    resolveConflict()
  }, [initialBody, detail, clearLocalDraft, replaceBody, resolveConflict])

  const adoptRevisionFromHistory = useCallback(
    (revision: { body: LexicalEditorState; revisionNo: number }) => {
      if (!isEditing || !detail) {
        return
      }
      replaceBody(revision.body, `${detail.entity.id}:adopt-revision:${revision.revisionNo}:${Date.now()}`)
      setStatus({
        kind: 'info',
        message: t('admin.editor.persist.revisionLoaded', { revision: revision.revisionNo }),
      })
    },
    [isEditing, detail, replaceBody, t],
  )

  const isPending = isSubmittingAny || isCreating
  const isSavingDraft = upsertMetaMutation.isPending || saveDraftMutation.isPending
  const isPublishing = publishMutation.isPending
  const isUnpublishing = unpublishMutation.isPending
  const isBodyDirty = !areLexicalEditorStatesEquivalent(body, lastSavedBody)

  return {
    status,
    displaySaveAtMs,
    isBodyDirty,
    previewBanner: banner,
    dismissPreviewBanner,
    isPending,
    isSavingDraft,
    isPublishing,
    isUnpublishing,
    isCreating,
    persistCreate,
    persistSave,
    persistPublish,
    persistUnpublish,
    expectedToken,
    latestRevision,
    publishedRevision,
    conflict,
    adoptLocalDraft,
    adoptServerVersion,
    adoptRevisionFromHistory,
  }
}
