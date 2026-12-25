import type { AdminRevisionDto } from '@kobato/api/contracts/admin/revision'
import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { EntityMetaRow } from '@kobato/db/sqlite/operations/content/entity-meta'
import type { PublishRevisionResult, SaveRevisionResult } from '@kobato/db/sqlite/operations/content/entity-revision'
import type { EntityType } from '@kobato/db/sqlite/target'
import type { ContentRow } from '@kobato/db/sqlite/types'
import type { Actor } from '@kobato/server/domains/identity/types'
import type { RestoreEntityResult } from '@kobato/server/domains/publishing/entity-store'
import type { MusicEmbedResolver } from '@kobato/server/domains/publishing/music-snapshot'
import type { CmsModelFor, EntityMetaPolicy } from '@kobato/server/domains/publishing/policy'

import { compactLexicalEditorState } from '@kobato/api/floor/lexical/dialect'
import { isUniqueConstraintError } from '@kobato/db/sqlite/errors'
import { SlugOccupiedError, findEntityMetaById } from '@kobato/db/sqlite/operations/content/entity-meta'
import {
  MissingContentOwnerError,
  findContentById,
  findLatestDraft,
  findLatestRevision,
  publishLatestRevision,
  saveDraftRevision,
} from '@kobato/db/sqlite/operations/content/entity-revision'
import { collectLexicalHeadings, collectLexicalImageStoragePaths } from '@kobato/document/headless/collect'
import { isEquivalentPublishedContent } from '@kobato/document/headless/equivalence'
import { canonicalizeLexicalEditorState } from '@kobato/server/domains/publishing/canonicalize'
import { syncLibraryImageBlocks } from '@kobato/server/domains/publishing/image-sync'
import { snapshotMusicPlayerMeta } from '@kobato/server/domains/publishing/music-snapshot'
import { toAdminRevisionDto } from '@kobato/server/domains/publishing/projection'
import { rescheduleScheduledPublish } from '@kobato/server/domains/publishing/scheduled-publish'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { type BodyProjections, computeBodyProjections } from '@kobato/server/infra/lexical/lexical-projection'
import { type Logger, getLogger } from '@kobato/server/infra/logger'
import { deriveSlug } from '@kobato/server/infra/slug/derive'

const log = getLogger('content.lifecycle')

export interface RevisionLifecycle<TMeta extends { id: number; publishedRevisionId: number | null }, TPreview> {
  entityType: EntityType
  findMetaById(db: Database, id: number): TMeta | null
  findPublicMetaBySlug(db: Database, slug: string): TMeta | null
  assertAccess: (meta: TMeta | null, actor: Actor) => asserts meta is TMeta
  canPreviewDraft(actor: Actor, meta: TMeta): boolean
  projectPreview(meta: TMeta, revision: ContentRow | null): TPreview
  recordForceOverwrite(entry: ForceOverwriteEntry<TMeta>): void
  afterPublish(
    db: Database,
    meta: TMeta,
    body: LexicalEditorState,
    warnings: ErrorMessageDescriptor[],
    settings: BlogSettingsBundle | null,
  ): Promise<void>
}

export interface ForceOverwriteEntry<TMeta> {
  mode: 'draft' | 'publish'
  authorId: number | null
  meta: TMeta
  overwritten: ContentRow
  expectedClientRevisionToken?: string | null
  resultRow: ContentRow
}

export function recordForceOverwriteAudit<TMeta extends { id: number }>(
  auditLog: Logger,
  metaIdKey: 'postMetaId' | 'pageMetaId',
  entry: ForceOverwriteEntry<TMeta>,
): void {
  auditLog.info('force_overwrite_save', {
    mode: entry.mode,
    actor: entry.authorId === null ? null : entry.authorId.toString(),
    [metaIdKey]: entry.meta.id.toString(),
    overwrittenRevisionId: entry.overwritten.id.toString(),
    overwrittenRevisionToken: entry.overwritten.clientRevisionToken,
    clientExpectedToken: entry.expectedClientRevisionToken ?? null,
    resultRevisionId: entry.resultRow.id.toString(),
  })
}

export interface SaveBodyInput {
  entityId: number
  body: unknown
  resolveMusicEmbeds: MusicEmbedResolver
  expectedClientRevisionToken?: string | null
  force?: boolean
  authorId: number | null
  publishedAt?: Date
  settings: BlogSettingsBundle | null
}

export type SaveBodyResult =
  | { status: 'saved'; revision: AdminRevisionDto; warning?: string }
  | {
      status: 'conflict'
      latest: AdminRevisionDto
      expectedToken: string
      warning?: string
    }

export interface DraftPreviewResult<TPreview> {
  preview: TPreview
  hasNewerDraft: boolean
}

export type SaveBodyOutcome = SaveBodyResult & { warningDescriptors: ErrorMessageDescriptor[] }

export interface SaveBodyEffects {
  syncLibraryImages?: (db: Database, state: LexicalEditorState) => Promise<void>
  findLatestRevision?: (db: Database, entityType: EntityType, ownerId: number) => Promise<ContentRow | null>
  computeProjections?: (body: LexicalEditorState, settings: BlogSettingsBundle | null) => Promise<BodyProjections>
}

export async function saveBody<TMeta extends { id: number; publishedRevisionId: number | null }, TPreview>(
  db: Database,
  lifecycle: RevisionLifecycle<TMeta, TPreview>,
  input: SaveBodyInput,
  mode: 'draft' | 'publish',
  actor: Actor,
  effects: SaveBodyEffects = {},
): Promise<SaveBodyOutcome> {
  const syncImages =
    effects.syncLibraryImages ??
    ((database: Database, state: LexicalEditorState) => syncLibraryImageBlocks(database, state))
  const findLatest =
    effects.findLatestRevision ??
    ((database: Database, type: EntityType, ownerId: number) => findLatestRevision(database, type, ownerId))
  const computeProjections =
    effects.computeProjections ??
    ((b: LexicalEditorState, s: BlogSettingsBundle | null) => computeBodyProjections(b, s))

  const meta = lifecycle.findMetaById(db, input.entityId)
  lifecycle.assertAccess(meta, actor)
  const body = await canonicalizeLexicalEditorState(input.body)
  await snapshotMusicPlayerMeta(body, input.resolveMusicEmbeds)
  const warnings: ErrorMessageDescriptor[] = []

  try {
    await syncImages(db, body)
  } catch (err: unknown) {
    log.warn('sync library image blocks failed', {
      entityType: lifecycle.entityType,
      entityId: input.entityId,
      error: err,
    })
    warnings.push(descriptorFor('content.warning.imageSyncFailed'))
  }

  const imageSources = collectLexicalImageStoragePaths(body)
  const headings = collectLexicalHeadings(body, { toSlug: deriveSlug })

  const needsLatest = input.force === true || mode === 'draft'
  const latestRevision = needsLatest ? await findLatest(db, lifecycle.entityType, meta.id) : null
  const overwriteContext = input.force === true ? latestRevision : null
  const repoInput = {
    ownerId: meta.id,
    body: compactLexicalEditorState(body),
    imageSources,
    headings,
    authorId: input.authorId,
    expectedClientRevisionToken: input.expectedClientRevisionToken,
    force: input.force,
  }

  let projections: BodyProjections | null = null
  if (!(mode === 'draft' && isEquivalentPublishedContent(latestRevision ?? undefined, repoInput))) {
    try {
      projections = await computeProjections(body, input.settings)
    } catch (err: unknown) {
      log.warn('body projection computation failed; projection columns left untouched', {
        entityType: lifecycle.entityType,
        entityId: input.entityId,
        error: err,
      })
      warnings.push(descriptorFor('content.warning.projectionFailed'))
    }
  }

  const result: SaveRevisionResult | PublishRevisionResult = (() => {
    try {
      return mode === 'draft'
        ? saveDraftRevision(db, lifecycle.entityType, { ...repoInput, projections })
        : publishLatestRevision(db, lifecycle.entityType, {
            ...repoInput,
            projections,
            publishedAt: input.publishedAt,
          })
    } catch (error) {
      return mapMissingOwner(error)
    }
  })()

  const wroteSuccessfully = result.status === 'saved' || result.status === 'published'
  if (input.force === true && wroteSuccessfully && overwriteContext !== null) {
    if (
      input.expectedClientRevisionToken === undefined ||
      input.expectedClientRevisionToken !== overwriteContext.clientRevisionToken
    ) {
      lifecycle.recordForceOverwrite({
        mode,
        authorId: input.authorId,
        meta,
        overwritten: overwriteContext,
        expectedClientRevisionToken: input.expectedClientRevisionToken,
        resultRow: result.row,
      })
    }
  }
  if (mode === 'publish' && wroteSuccessfully) {
    const publishedMeta = lifecycle.findMetaById(db, input.entityId) ?? meta
    await lifecycle.afterPublish(db, publishedMeta, body, warnings, input.settings)
    rescheduleScheduledPublish()
  }
  return { ...projectSaveResult(result), warningDescriptors: warnings }
}

export async function loadDraftPreviewBySlug<
  TMeta extends { id: number; publishedRevisionId: number | null },
  TPreview,
>(
  db: Database,
  lifecycle: RevisionLifecycle<TMeta, TPreview>,
  slug: string,
  actor: Actor,
): Promise<DraftPreviewResult<TPreview> | null> {
  const meta = lifecycle.findPublicMetaBySlug(db, slug)
  if (meta === null || !lifecycle.canPreviewDraft(actor, meta)) {
    return null
  }
  const draft = await findLatestDraft(db, lifecycle.entityType, meta.id)
  let revision: ContentRow | null = draft
  if (revision === null && meta.publishedRevisionId !== null) {
    revision = findContentById(db, meta.publishedRevisionId)
  }
  return { preview: lifecycle.projectPreview(meta, revision), hasNewerDraft: draft !== null }
}

function mapMissingOwner(error: unknown): never {
  if (error instanceof MissingContentOwnerError) {
    throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: error.entityType }))
  }
  throw error
}

function projectSaveResult(result: SaveRevisionResult | PublishRevisionResult): SaveBodyResult {
  if (result.status === 'conflict') {
    return {
      status: 'conflict',
      latest: toAdminRevisionDto(result.latest),
      expectedToken: result.expectedToken,
    }
  }
  return { status: 'saved', revision: toAdminRevisionDto(result.row) }
}

export function rethrowSlugConflict(err: unknown, entityType: EntityType, slug: string): never {
  if (err instanceof SlugOccupiedError) {
    throw new DomainError(
      'CONFLICT',
      descriptorFor('content.error.slugTakenByEntity', { slug, entity: err.occupantType }),
    )
  }
  if (isUniqueConstraintError(err, `${entityType}.slug`) || isUniqueConstraintError(err, 'slug_registry.slug')) {
    throw new DomainError('CONFLICT', descriptorFor('content.error.slugConflict', { slug }))
  }
  throw err
}

export function restoreSlugWarningDescriptors(
  entityType: EntityType,
  slug: string,
  result: RestoreEntityResult,
): ErrorMessageDescriptor[] {
  if (result.slugConflict !== undefined) {
    return [
      descriptorFor('content.warning.slugTakenOnRestore', {
        slug,
        occupant: result.slugConflict.occupantType,
        target: entityType,
      }),
    ]
  }
  if (result.slugStolen === true) {
    return [descriptorFor('content.warning.slugStolenOnRestore', { slug, target: entityType })]
  }
  return []
}

export function revisionLifecycleForPolicy<T extends EntityType>(
  policy: EntityMetaPolicy<T>,
): RevisionLifecycle<EntityMetaRowByKind<T>, CmsModelFor<T>> {
  return {
    entityType: policy.kind,
    findMetaById(db, id) {
      return findEntityMetaById(db, policy.kind, id)
    },
    findPublicMetaBySlug(db, slug) {
      return policy.findPublicMetaBySlug(db, slug)
    },
    assertAccess(meta, actor): asserts meta is EntityMetaRowByKind<T> {
      policy.assertAccess(meta, actor)
    },
    canPreviewDraft(actor, meta) {
      return policy.canPreviewDraft(actor, meta)
    },
    projectPreview(meta, revision) {
      return policy.toCmsPreview(meta, revision)
    },
    recordForceOverwrite: (entry) => policy.recordForceOverwrite(entry),
    afterPublish(db, meta, body, warnings, settings) {
      return policy.onPublished(db, meta, body, warnings, settings)
    },
  }
}

type EntityMetaRowByKind<T extends EntityType> = EntityMetaRow<T>
