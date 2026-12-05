import type { SaveBodyOutput } from '@kobato/api/contracts/admin/revision'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'

import { EMPTY_LEXICAL_EDITOR_STATE } from '@kobato/api/floor/lexical/schema'

import type { AutosaveStatus } from '@/ui/editor-shell/drafts/use-autosave'
import type { ActionBannerKind, ActionBannerState, PendingBannerLegs } from '@/ui/editor-shell/editor-shell-banner'
import type {
  EditorMetaShape,
  EditorShellDetail,
  EditorShellStatus,
  EntityLike,
  RevisionLike,
} from '@/ui/editor-shell/editor-shell-types'

import { armBannerLegs, settleBannerLeg } from '@/ui/editor-shell/editor-shell-banner'
import { deriveBaselineRevision, deriveBaselineUpdatedAtMs } from '@/ui/editor-shell/editor-shell-derived'
import {
  planBodySave,
  planCreatePublishedAt,
  planDraftSave,
  planPublish,
  verdictBodySave,
  type SaveBodyVerdict,
} from '@/ui/editor-shell/editor-shell-persist-plan'
import { errorMessageOf, reduceStatus } from '@/ui/editor-shell/editor-shell-status'

export interface EditorSaveCoreState {
  status: EditorShellStatus
  displaySaveAtMs: number | null
  lastSavedBody: LexicalEditorState
  serverPublishedAtIso: string | null
  expectedToken: string | null
  latestRevision: RevisionLike | null
  publishedRevision: RevisionLike | null
  serverConflicted: boolean
  banner: ActionBannerState | null
  isCreating: boolean
}

export interface EditorSaveNotifications<TMeta> {
  applyServerMeta: (meta: TMeta) => void
  markMetaPublished: () => void
}

export interface EditorSaveCoreArgs<TMeta extends EditorMetaShape, TEntity extends EntityLike> {
  detail: EditorShellDetail<TEntity> | undefined
  metaDraftFromEntity: (entity: TEntity) => TMeta
  notifications: EditorSaveNotifications<TMeta>
}

export interface EditorSaveCore<TEntity extends EntityLike> {
  get state(): EditorSaveCoreState
  subscribe(listener: (state: EditorSaveCoreState) => void): () => void
  beginDraftSave(args: { pickerPublishedAt: string; body: LexicalEditorState; now: number }): {
    publishedAt: string | null | undefined
    bodyDiverged: boolean
  }
  beginPublish(args: { pickerPublishedAt: string; body: LexicalEditorState; nowIso: string }): {
    publishedAtField: string | undefined
  }
  beginSave(): void
  beginCreate(args: { pickerPublishedAt: string }): { publishedAt: string | undefined }
  bindAutosaveBaselineAdvance(advance: (body: LexicalEditorState) => void): void
  noteBodySaved(payload: SaveBodyOutput, now: Date, bannerSlug: string): SaveBodyVerdict
  notePublishSaved(payload: SaveBodyOutput, now: Date, bannerSlug: string): SaveBodyVerdict
  noteStatusError(message: string): void
  failSave(error: unknown, fallbackMessage: string): void
  failPublish(error: unknown, fallbackMessage: string): void
  noteMetaSaved(entity: TEntity): void
  noteUnpublishSaved(entity: TEntity): void
  noteAutosaveStatus(status: AutosaveStatus): void
  adoptServerBody(body: LexicalEditorState): void
  noteRevisionLoaded(message: string): void
  dismissBanner(): void
}

export function createEditorSaveCore<TMeta extends EditorMetaShape, TEntity extends EntityLike>(
  args: EditorSaveCoreArgs<TMeta, TEntity>,
): EditorSaveCore<TEntity> {
  const { detail, metaDraftFromEntity, notifications } = args
  const baseline = deriveBaselineRevision(detail)

  let status: EditorShellStatus = { kind: 'idle' }
  let displaySaveAtMs: number | null = deriveBaselineUpdatedAtMs(detail)
  let lastSavedBody: LexicalEditorState = baseline?.body ?? EMPTY_LEXICAL_EDITOR_STATE
  let serverPublishedAtIso: string | null = detail?.entity.publishedAt ?? null
  let expectedToken: string | null = baseline?.clientRevisionToken ?? null
  let latestRevision: RevisionLike | null = detail?.latestRevision ?? null
  let publishedRevision: RevisionLike | null = detail?.publishedRevision ?? null
  let serverConflicted = false
  let banner: ActionBannerState | null = null
  let isCreating = false

  let pendingBannerLegs: PendingBannerLegs | null = null
  let pendingBodySnapshot: LexicalEditorState | null = null
  let publishedAtBeforePublish: string | null = null
  let advanceAutosaveBaseline: ((body: LexicalEditorState) => void) | null = null

  const listeners = new Set<(state: EditorSaveCoreState) => void>()

  const snapshot = (): EditorSaveCoreState => ({
    status,
    displaySaveAtMs,
    lastSavedBody,
    serverPublishedAtIso,
    expectedToken,
    latestRevision,
    publishedRevision,
    serverConflicted,
    banner,
    isCreating,
  })

  const emit = () => {
    const fresh = snapshot()
    for (const listener of listeners) {
      listener(fresh)
    }
  }

  const armBanner = (kind: ActionBannerKind, legs: number) => {
    pendingBannerLegs = armBannerLegs(kind, legs)
  }

  const cancelBannerLegs = () => {
    pendingBannerLegs = null
  }

  const settleBannerLegs = (slug: string) => {
    const settled = settleBannerLeg(pendingBannerLegs, slug)
    pendingBannerLegs = settled.pending
    if (settled.banner !== null) {
      banner = settled.banner
    }
  }

  const noteDisplaySaveAt = (iso: string) => {
    const saveMs = Date.parse(iso)
    if (!Number.isNaN(saveMs)) {
      displaySaveAtMs = saveMs
    }
  }

  const updateAfterSave = (revision: RevisionLike) => {
    serverConflicted = false
    expectedToken = revision.clientRevisionToken
    latestRevision = revision
    if (revision.status === 'published') {
      publishedRevision = revision
    }
  }

  const noteEntitySaved = (entity: TEntity, afterSaved: () => void) => {
    status = reduceStatus(status, { kind: 'saved', at: new Date() })
    notifications.applyServerMeta(metaDraftFromEntity(entity))
    serverPublishedAtIso = entity.publishedAt
    noteDisplaySaveAt(entity.updatedAt)
    afterSaved()
    emit()
  }

  return {
    get state(): EditorSaveCoreState {
      return snapshot()
    },

    subscribe(listener: (state: EditorSaveCoreState) => void): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    beginDraftSave({ pickerPublishedAt, body, now }) {
      const plan = planDraftSave({
        pickerPublishedAt,
        serverPublishedAtIso,
        now,
        body,
        lastSavedBody,
      })
      status = { kind: 'saving' }
      armBanner('draft', plan.bannerLegs)
      if (plan.bodyDiverged) {
        pendingBodySnapshot = body
      }
      emit()
      return { publishedAt: plan.publishedAt, bodyDiverged: plan.bodyDiverged }
    },

    beginPublish({ pickerPublishedAt, body, nowIso }) {
      const plan = planPublish({ pickerPublishedAt, nowIso })
      status = { kind: 'saving' }
      armBanner('published', 1)
      pendingBodySnapshot = body
      publishedAtBeforePublish = serverPublishedAtIso
      serverPublishedAtIso = plan.optimisticServerPublishedAtIso
      emit()
      return { publishedAtField: plan.publishedAtField }
    },

    beginSave() {
      status = { kind: 'saving' }
      emit()
    },

    beginCreate({ pickerPublishedAt }) {
      status = { kind: 'saving' }
      isCreating = true
      emit()
      return { publishedAt: planCreatePublishedAt(pickerPublishedAt) }
    },

    bindAutosaveBaselineAdvance(advance) {
      advanceAutosaveBaseline = advance
    },

    noteBodySaved(payload, now, bannerSlug) {
      isCreating = false
      const plan = planBodySave(payload, pendingBodySnapshot, now)
      if (plan.kind === 'conflict') {
        pendingBodySnapshot = null
        serverConflicted = true
        status = { kind: 'conflict', expectedToken: plan.expectedToken }
        cancelBannerLegs()
        emit()
        return { kind: 'conflict', expectedToken: plan.expectedToken }
      }
      if (plan.consumePendingSnapshot && pendingBodySnapshot !== null) {
        advanceAutosaveBaseline?.(pendingBodySnapshot)
      }
      pendingBodySnapshot = null
      status = plan.status
      noteDisplaySaveAt(plan.revision.updatedAt)
      settleBannerLegs(bannerSlug)
      updateAfterSave(plan.revision)
      lastSavedBody = plan.revision.body
      emit()
      return verdictBodySave(payload)
    },

    notePublishSaved(payload, now, bannerSlug) {
      const verdict = this.noteBodySaved(payload, now, bannerSlug)
      if (payload.status === 'saved') {
        notifications.markMetaPublished()
      }
      return verdict
    },

    noteStatusError(message) {
      status = { kind: 'error', message }
      emit()
    },

    failSave(error, fallbackMessage) {
      pendingBodySnapshot = null
      isCreating = false
      status = { kind: 'error', message: errorMessageOf(error, fallbackMessage) }
      cancelBannerLegs()
      emit()
    },

    failPublish(error, fallbackMessage) {
      serverPublishedAtIso = publishedAtBeforePublish
      this.failSave(error, fallbackMessage)
    },

    noteMetaSaved(entity) {
      noteEntitySaved(entity, () => settleBannerLegs(entity.slug))
    },

    noteUnpublishSaved(entity) {
      noteEntitySaved(entity, () => {
        banner = null
      })
    },

    noteAutosaveStatus(autosaveStatus) {
      if (autosaveStatus.kind === 'saving') {
        status = { kind: 'saving' }
      } else if (autosaveStatus.kind === 'saved') {
        status = reduceStatus(status, { kind: 'saved', at: new Date(autosaveStatus.at) })
      } else if (autosaveStatus.kind === 'retrying') {
        status = { kind: 'error', message: autosaveStatus.message }
      } else {
        return
      }
      emit()
    },

    adoptServerBody(body) {
      lastSavedBody = body
      emit()
    },

    noteRevisionLoaded(message) {
      status = { kind: 'info', message }
      emit()
    },

    dismissBanner() {
      banner = null
      emit()
    },
  }
}
