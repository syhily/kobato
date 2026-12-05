import type { SaveBodyInput, SaveBodyOutput } from '@kobato/api/contracts/admin/revision'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'
import type { Dispatch, SetStateAction } from 'react'
import type { NavigateFunction } from 'react-router'

import type { CreateDraftConfig } from '@/ui/editor-shell/drafts/use-create-draft'
import type { LocalDraftConfig } from '@/ui/editor-shell/drafts/use-local-draft'

export type EditorShellStatus =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved'; at: Date }
  | { kind: 'warning'; message: string }
  | { kind: 'error'; message: string }
  | { kind: 'conflict'; expectedToken: string }
  | { kind: 'info'; message: string }

export type ConflictFreezeSource = 'local' | 'server'

export type PublishState =
  | { kind: 'not-published-yet' }
  | { kind: 'published-current'; revisionNo: number }
  | { kind: 'draft-ahead'; draftRevisionNo: number; publishedRevisionNo: number | null }
  | { kind: 'unpublished'; lastPublishedRevisionNo: number | null }

export type SidebarPublishStatus = 'never-saved' | 'offline' | 'scheduled' | 'live' | 'live-with-draft-ahead'

export type SidebarRevisionSummary =
  | { kind: 'no-revision' }
  | { kind: 'published-current'; revisionNo: number }
  | { kind: 'draft-ahead'; draftRevisionNo: number; publishedRevisionNo: number | null }

export type SidebarSaveStatus =
  | { kind: 'saving' }
  | { kind: 'saved'; atMs: number }
  | { kind: 'unsaved' }
  | { kind: 'conflict' }
  | { kind: 'warning'; message: string }
  | { kind: 'error'; message: string }
  | { kind: 'info'; message: string }

export interface RevisionLike {
  id: string
  revisionNo: number
  status: 'draft' | 'published'
  body: LexicalEditorState
  clientRevisionToken: string
  updatedAt: string
}

export interface EntityLike {
  id: string
  slug: string
  updatedAt: string
  publishedAt: string | null
}

export interface EditorShellDetail<TEntity extends EntityLike> {
  entity: TEntity
  latestRevision: RevisionLike | null
  publishedRevision: RevisionLike | null
}

export interface UseEditorShellStateArgs<
  TMeta,
  TEntity extends EntityLike,
  TUpsertMetaInput = Record<string, unknown>,
> {
  mode: 'create' | 'edit'

  detail?: EditorShellDetail<TEntity>

  emptyMeta: TMeta
  metaDraftFromEntity: (entity: TEntity) => TMeta
  metaDraftsEqual: (a: TMeta, b: TMeta) => boolean
  localDraftConfig: LocalDraftConfig<LexicalEditorState>
  createDraftConfig: CreateDraftConfig<LexicalEditorState>

  upsertMetaFn: (input: TUpsertMetaInput) => Promise<TEntity>
  saveDraftFn: (input: SaveBodyInput) => Promise<SaveBodyOutput>
  publishFn: (input: SaveBodyInput) => Promise<SaveBodyOutput>
  unpublishFn: (input: { id: string }) => Promise<TEntity>

  buildUpsertMetaPayload: (input: { meta: TMeta; id?: string; publishedAt?: string | null }) => TUpsertMetaInput

  directSaveDraft: (input: {
    id: string
    body: LexicalEditorState
    expectedClientRevisionToken?: string | null
    force?: boolean
  }) => Promise<SaveBodyOutput>

  editPath: (id: string) => string
  navigate: NavigateFunction
}

export interface EditorToolbarState {
  metaOpen: boolean
  setMetaOpen: Dispatch<SetStateAction<boolean>>
  published: boolean
  isPending: boolean
  isSavingDraft: boolean
  isPublishing: boolean
  isUnpublishing: boolean
  isCreating: boolean
  canPersistMeta: boolean
  canPublish: boolean
  publishStatus: SidebarPublishStatus | null
  persistCreate: () => Promise<void>
  persistSave: () => void
  persistPublish: () => void
  persistUnpublish: () => void
}

export interface EditorSidebarState<TMeta> {
  draft: TMeta
  onChange: Dispatch<SetStateAction<TMeta>>
  disabled: boolean
  publishStatus: SidebarPublishStatus | null
  revisionSummary: SidebarRevisionSummary | null
  saveStatus: SidebarSaveStatus
  expectedToken: string | null
  body: LexicalEditorState
  adoptRevisionFromHistory: (revision: { body: LexicalEditorState; revisionNo: number }) => void
}

export interface EditorDialogState {
  conflict: EditorShellLocalConflict | null
  serverBody: LexicalEditorState
  baselineUpdatedAtMs: number | null
  adoptLocalDraft: () => Promise<void>
  adoptServerVersion: () => void
}

export interface UseEditorShellStateOutput<TMeta> {
  meta: TMeta
  setMeta: Dispatch<SetStateAction<TMeta>>
  body: LexicalEditorState
  setBody: Dispatch<SetStateAction<LexicalEditorState>>
  bodyKey: string
  initialBody: LexicalEditorState
  isEditing: boolean
  metaOpen: boolean
  setMetaOpen: Dispatch<SetStateAction<boolean>>
  isLg: boolean
  previewBanner: { kind: 'draft' | 'published'; slug: string } | null
  dismissPreviewBanner: () => void
  createDraftSavedAt: number | null
  toolbar: EditorToolbarState
  sidebar: EditorSidebarState<TMeta>
  dialog: EditorDialogState
}

export interface EditorShellLocalConflict {
  localBody: LexicalEditorState
  localSavedAt: number
}

interface EditorPersistenceDraft<TMeta> {
  meta: TMeta
  body: LexicalEditorState
  initialBody: LexicalEditorState
}

interface EditorPersistenceMutations<
  TMeta extends { title: string; slug: string; published: boolean; publishedAt: string },
  TEntity extends EntityLike,
  TUpsertMetaInput,
> {
  upsertMetaFn: UseEditorShellStateArgs<TMeta, TEntity, TUpsertMetaInput>['upsertMetaFn']
  saveDraftFn: UseEditorShellStateArgs<TMeta, TEntity, TUpsertMetaInput>['saveDraftFn']
  publishFn: UseEditorShellStateArgs<TMeta, TEntity, TUpsertMetaInput>['publishFn']
  unpublishFn: UseEditorShellStateArgs<TMeta, TEntity, TUpsertMetaInput>['unpublishFn']
  buildUpsertMetaPayload: UseEditorShellStateArgs<TMeta, TEntity, TUpsertMetaInput>['buildUpsertMetaPayload']
  directSaveDraft: UseEditorShellStateArgs<TMeta, TEntity, TUpsertMetaInput>['directSaveDraft']
}

interface EditorPersistenceNotifications<TMeta> {
  applyServerMeta: (meta: TMeta) => void
  markMetaPublished: () => void
  replaceBody: (body: LexicalEditorState, key: string) => void
}

export interface UseEditorPersistenceArgs<
  TMeta extends { title: string; slug: string; published: boolean; publishedAt: string },
  TEntity extends EntityLike,
  TUpsertMetaInput = Record<string, unknown>,
> {
  detail?: EditorShellDetail<TEntity>
  draft: EditorPersistenceDraft<TMeta>
  localDraftConfig: LocalDraftConfig<LexicalEditorState>
  mutations: EditorPersistenceMutations<TMeta, TEntity, TUpsertMetaInput>
  metaDraftFromEntity: (entity: TEntity) => TMeta
  notifications: EditorPersistenceNotifications<TMeta>
  routing: {
    editPath: (id: string) => string
    navigate: NavigateFunction
  }
  createDraft: { migrateToEditKey: (id: string, token: string, body: LexicalEditorState) => void }
}
