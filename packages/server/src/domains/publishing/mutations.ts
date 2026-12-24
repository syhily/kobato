import type { AdminPageDto } from '@kobato/api/contracts/admin/pages'
import type { AdminPostDto } from '@kobato/api/contracts/admin/posts'
import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { Page, Post } from '@kobato/api/floor/catalog/model'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { EntityType } from '@kobato/db/sqlite/target'
import type { ContentRow, PageMetaRow, PostMetaRow } from '@kobato/db/sqlite/types'
import type { Actor } from '@kobato/server/domains/identity/service'

import {
  type EntityMetaRow,
  findEntityMetaById,
  findPublicEntityMetaBySlug,
  updateEntityMetaById,
} from '@kobato/db/sqlite/operations/content/entity-meta'
import { findContentById } from '@kobato/db/sqlite/operations/content/entity-revision'
import { removePostSearchIndex, upsertPostSearchIndex } from '@kobato/db/sqlite/operations/content/post-search'
import { findCategoryById } from '@kobato/db/sqlite/operations/taxonomy/category'
import { findTagNamesByPostId } from '@kobato/db/sqlite/operations/taxonomy/tag'
import {
  assertOwnPostOr404,
  assertPageOr404,
  canPreviewPageDraft,
  canPreviewPostDraft,
} from '@kobato/server/domains/publishing/access'
import {
  createEntityWithSlug,
  restoreEntityReclaimingSlug,
  softDeleteEntityWithSlug,
  updateEntityWithSlug,
} from '@kobato/server/domains/publishing/entity-store'
import {
  type DraftPreviewResult,
  type RevisionLifecycle,
  type SaveBodyInput,
  type SaveBodyOutcome,
  loadDraftPreviewBySlug,
  recordForceOverwriteAudit,
  rethrowSlugConflict,
  restoreSlugWarningDescriptors,
  saveBody,
} from '@kobato/server/domains/publishing/lifecycle'
import { isLive, isPromoted } from '@kobato/server/domains/publishing/live-gate'
import {
  type ContentMetaWriteFields,
  mergedMetaPatch,
  resolveContentLanguage,
} from '@kobato/server/domains/publishing/meta-fields'
import {
  resolveCategoryName,
  toAdminPageDto,
  toAdminPostDto,
  toCmsPage,
  toCmsPost,
} from '@kobato/server/domains/publishing/projection'
import { rescheduleScheduledPublish } from '@kobato/server/domains/publishing/scheduled-publish'
import { indexPostFromRevision } from '@kobato/server/domains/publishing/search-index'
import { invalidateContent, runPostPublishHooks } from '@kobato/server/domains/publishing/service'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { computeBodyText } from '@kobato/server/infra/lexical/lexical-projection'
import { getLogger } from '@kobato/server/infra/logger'
import { resolveSlug } from '@kobato/server/infra/slug/resolve'

const log = getLogger('posts.mutations')

export interface PostMetaWriteInput extends ContentMetaWriteFields {
  visible?: boolean
  pinnedAt?: Date | null
  categoryId?: number | null
  tags?: string[]
  alias?: string[]
}

const INDEX_FAILURE_WARNING: ErrorMessageDescriptor = {
  messageKey: 'content.warning.searchIndexFailed',
  fallbackMessage: 'The search index update failed; this post may not appear in search results.',
}

const POST_AUDIT_SCOPE = 'audit.cms.posts'

function postOgTarget(meta: PostMetaRow) {
  return { slug: meta.slug, title: meta.title, summary: meta.summary, cover: meta.cover }
}

function tagSeedsFor(input: PostMetaWriteInput): { name: string; slug: string }[] {
  return (input.tags ?? []).map((name) => ({ name, slug: resolveSlug(undefined, name, { entity: 'taxonomy' }) }))
}

async function indexPostRecord(
  db: Database,
  postId: number,
  source: { kind: 'body'; body: LexicalEditorState } | { kind: 'revision'; revision: ContentRow },
): Promise<ErrorMessageDescriptor | undefined> {
  try {
    if (source.kind === 'body') {
      upsertPostSearchIndex(db, postId, computeBodyText(source.body))
      return undefined
    }
    const indexed = await indexPostFromRevision(db, postId, source.revision)
    if (!indexed) {
      log.warn('post search index skipped: the revision body is not a Lexical state', { postId: postId.toString() })
      return INDEX_FAILURE_WARNING
    }
    return undefined
  } catch (err) {
    log.warn('index post failed', { postId, error: err })
    return INDEX_FAILURE_WARNING
  }
}

async function loadPostExtras(
  db: Database,
  meta: PostMetaRow,
  tags?: string[],
): Promise<{ tags: string[]; categoryName: string }> {
  const resolvedTags = tags ?? (await findTagNamesByPostId(db, meta.id))
  const categoryName = await resolveCategoryName(db, meta.categoryId)
  return { tags: resolvedTags, categoryName }
}

async function recordPostChange(
  db: Database,
  meta: PostMetaRow,
  event: 'create' | 'update' | 'delete' | 'unpublish',
): Promise<void> {
  if ((event === 'create' || event === 'update') && !isPromoted(meta)) {
    return
  }
  invalidateContent({ entity: 'post' }, isLive(meta) ? postOgTarget(meta) : null)
  if (event === 'unpublish') {
    try {
      removePostSearchIndex(db, meta.id)
    } catch (err) {
      log.warn('remove post index failed', { postId: meta.id, error: err })
    }
    return
  }
  if (event === 'update' && isPromoted(meta)) {
    const revision = findContentById(db, meta.publishedRevisionId)
    if (revision !== null) {
      await indexPostRecord(db, meta.id, { kind: 'revision', revision })
    }
  }
}

export async function createPostMeta(
  db: Database,
  input: PostMetaWriteInput,
  authorId: number | null,
  actor: Actor,
): Promise<AdminPostDto> {
  const resolvedAuthorId = actor.role !== 'admin' ? actor.id : authorId
  const contentLanguage = resolveContentLanguage(input.contentLanguage)
  const slug = resolveSlug(input.slug, input.title, { entity: 'post' })
  if (input.categoryId != null && (await findCategoryById(db, input.categoryId)) === null) {
    throw new DomainError('BAD_REQUEST', descriptorFor('content.error.categoryNotFound'))
  }
  const now = new Date()
  try {
    const row = createEntityWithSlug(db, {
      entityType: 'post',
      slug,
      values: {
        slug,
        title: input.title,
        summary: input.summary ?? '',
        cover: input.cover ?? '',
        og: input.og ?? null,
        published: false,
        commentsEnabled: input.commentsEnabled ?? true,
        webmentionsEnabled: input.webmentionsEnabled ?? true,
        showToc: input.showToc ?? false,
        showUpdated: input.showUpdated ?? false,
        contentLanguage: contentLanguage ?? null,
        publishedAt: input.publishedAt ?? now,
        authorId: resolvedAuthorId,
        visible: input.visible ?? true,
        pinnedAt: input.pinnedAt === undefined ? null : input.pinnedAt,
        categoryId: input.categoryId ?? null,
        alias: input.alias ?? [],
      },
      tagSeeds: tagSeedsFor(input),
    })
    await recordPostChange(db, row, 'create')
    const extras = await loadPostExtras(db, row, input.tags)
    return toAdminPostDto(row, extras)
  } catch (err) {
    rethrowSlugConflict(err, 'post', slug)
  }
}

export async function updatePostMeta(
  db: Database,
  input: PostMetaWriteInput & { id: number },
  actor: Actor,
): Promise<AdminPostDto> {
  const id = input.id
  const contentLanguage = resolveContentLanguage(input.contentLanguage)
  const slug = resolveSlug(input.slug, input.title, { entity: 'post' })
  const existing = findEntityMetaById(db, 'post', id)
  assertOwnPostOr404(existing, actor)
  if (input.categoryId != null && (await findCategoryById(db, input.categoryId)) === null) {
    throw new DomainError('BAD_REQUEST', descriptorFor('content.error.categoryNotFound'))
  }
  const now = new Date()
  try {
    const updated = updateEntityWithSlug(db, {
      entityType: 'post',
      id,
      slug,
      slugChanged: existing.slug !== slug,
      patch: {
        ...mergedMetaPatch(input, existing, slug, contentLanguage, now),
        visible: input.visible ?? existing.visible,
        pinnedAt:
          input.pinnedAt === undefined
            ? existing.pinnedAt
            : input.pinnedAt === null
              ? null
              : (existing.pinnedAt ?? input.pinnedAt),
        categoryId: input.categoryId === undefined ? existing.categoryId : input.categoryId,
        alias: input.alias ?? existing.alias,
      },
      tagSeeds: tagSeedsFor(input),
    })
    if (updated === null) {
      throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: 'post' }))
    }
    await recordPostChange(db, updated, 'update')
    rescheduleScheduledPublish()
    const extras = await loadPostExtras(db, updated, input.tags)
    return toAdminPostDto(updated, extras)
  } catch (err) {
    rethrowSlugConflict(err, 'post', slug)
  }
}

async function deleteMetaById<T extends EntityType>(
  db: Database,
  entityType: T,
  id: number,
  assertAccess: (meta: EntityMetaRow<T> | null) => asserts meta is EntityMetaRow<T>,
  afterDelete: (db: Database, meta: EntityMetaRow<T>) => void | Promise<void>,
): Promise<{ deleted: boolean }> {
  const meta = findEntityMetaById(db, entityType, id)
  assertAccess(meta)
  const deleted = softDeleteEntityWithSlug(db, entityType, id)
  if (deleted) {
    await afterDelete(db, meta)
    rescheduleScheduledPublish()
  }
  return { deleted }
}

export async function deletePostMeta(db: Database, id: number, actor: Actor): Promise<{ deleted: boolean }> {
  return deleteMetaById(
    db,
    'post',
    id,
    (meta) => assertOwnPostOr404(meta, actor),
    (db, meta) => recordPostChange(db, meta, 'delete'),
  )
}

export async function deletePageMeta(
  db: Database,
  id: number,
  settings: BlogSettingsBundle | null,
): Promise<{ deleted: boolean }> {
  return deleteMetaById(db, 'page', id, assertPageOr404, (_db, meta) =>
    invalidateContent({ entity: 'page' }, isLive(meta) ? pageOgTarget(meta, settings) : null),
  )
}

export async function restorePostMeta(
  db: Database,
  id: number,
  actor: Actor,
): Promise<{ restored: boolean; warningDescriptors?: ErrorMessageDescriptor[] }> {
  const meta = findEntityMetaById(db, 'post', id)
  assertOwnPostOr404(meta, actor)
  const result = restoreEntityReclaimingSlug(db, 'post', id)
  if (!result.restored || result.meta === null) {
    return { restored: result.restored }
  }
  const restoredMeta = result.meta
  const slugWarnings = restoreSlugWarningDescriptors('post', restoredMeta.slug, result)
  let restoreWarning: ErrorMessageDescriptor | undefined
  invalidateContent({ entity: 'post' })
  if (isPromoted(restoredMeta) && result.publishedRevision !== null) {
    restoreWarning = await indexPostRecord(db, restoredMeta.id, {
      kind: 'revision',
      revision: result.publishedRevision,
    })
  }
  rescheduleScheduledPublish()

  const warnings = restoreWarning === undefined ? slugWarnings : [...slugWarnings, restoreWarning]
  return { restored: result.restored, ...(warnings.length === 0 ? {} : { warningDescriptors: warnings }) }
}

async function unpublishMetaById<T extends EntityType, D>(
  db: Database,
  entityType: T,
  id: number,
  assertAccess: (meta: EntityMetaRow<T> | null) => asserts meta is EntityMetaRow<T>,
  toDto: (db: Database, meta: EntityMetaRow<T>) => Promise<D> | D,
  afterUnpublish: (db: Database, meta: EntityMetaRow<T>) => void | Promise<void>,
): Promise<{ unpublished: boolean; dto: D }> {
  const existing = findEntityMetaById(db, entityType, id)
  assertAccess(existing)
  if (!existing.published) {
    return { unpublished: false, dto: await toDto(db, existing) }
  }
  const updated = updateEntityMetaById(db, entityType, id, { published: false })
  if (updated === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: entityType }))
  }
  await afterUnpublish(db, updated)
  rescheduleScheduledPublish()
  return { unpublished: true, dto: await toDto(db, updated) }
}

export async function unpublishPostMeta(
  db: Database,
  id: number,
  actor: Actor,
): Promise<{ unpublished: boolean; dto: AdminPostDto }> {
  return unpublishMetaById(
    db,
    'post',
    id,
    (meta) => assertOwnPostOr404(meta, actor),
    async (db, meta) => toAdminPostDto(meta, await loadPostExtras(db, meta)),
    async (db, meta) => recordPostChange(db, meta, 'unpublish'),
  )
}

export const postRevisionLifecycle: RevisionLifecycle<PostMetaRow, Post> = {
  entityType: 'post',
  findMetaById(db, id) {
    return findEntityMetaById(db, 'post', id)
  },
  findPublicMetaBySlug(db, slug) {
    return findPublicEntityMetaBySlug(db, 'post', slug)
  },
  assertAccess: assertOwnPostOr404,
  canPreviewDraft: canPreviewPostDraft,
  projectPreview: toCmsPost,
  recordForceOverwrite(entry) {
    recordForceOverwriteAudit(getLogger(POST_AUDIT_SCOPE), 'postMetaId', entry)
  },
  async afterPublish(db, meta, body, warnings, settings) {
    invalidateContent({ entity: 'post' }, postOgTarget(meta))
    const warning = await indexPostRecord(db, meta.id, { kind: 'body', body })
    if (warning !== undefined) {
      warnings.push(warning)
    }
    await runPostPublishHooks(db, meta, body, warnings, settings)
  },
}

export function savePostBody(
  db: Database,
  input: SaveBodyInput,
  mode: 'draft' | 'publish',
  actor: Actor,
): Promise<SaveBodyOutcome> {
  return saveBody(db, postRevisionLifecycle, input, mode, actor)
}

export function loadPostDraftPreview(
  db: Database,
  slug: string,
  actor: Actor,
): Promise<DraftPreviewResult<Post> | null> {
  return loadDraftPreviewBySlug(db, postRevisionLifecycle, slug, actor)
}

export interface PageMetaWriteInput extends ContentMetaWriteFields {
  showFriends?: boolean
}

function pageOgTarget(meta: PageMetaRow, settings: BlogSettingsBundle | null) {
  return {
    slug: meta.slug,
    title: meta.title,
    summary: meta.summary || settings?.siteIdentity?.description || '',
    cover: meta.cover,
  }
}

export async function createPageMeta(
  db: Database,
  input: PageMetaWriteInput,
  authorId: number | null,
  settings: BlogSettingsBundle | null,
): Promise<AdminPageDto> {
  const contentLanguage = resolveContentLanguage(input.contentLanguage)
  const slug = resolveSlug(input.slug, input.title, { entity: 'page' })
  const now = new Date()
  try {
    const row = createEntityWithSlug(db, {
      entityType: 'page',
      slug,
      values: {
        slug,
        title: input.title,
        summary: input.summary ?? '',
        cover: input.cover ?? '',
        og: input.og ?? null,
        published: false,
        commentsEnabled: input.commentsEnabled ?? true,
        webmentionsEnabled: input.webmentionsEnabled ?? true,
        showToc: input.showToc ?? false,
        showUpdated: input.showUpdated ?? false,
        contentLanguage: contentLanguage ?? null,
        publishedAt: input.publishedAt ?? now,
        authorId,
        showFriends: input.showFriends ?? false,
      },
    })
    invalidateContent({ entity: 'page' }, isLive(row) ? pageOgTarget(row, settings) : null)
    return toAdminPageDto(row)
  } catch (err) {
    rethrowSlugConflict(err, 'page', slug)
  }
}

export async function updatePageMeta(
  db: Database,
  input: PageMetaWriteInput & { id: number },
  settings: BlogSettingsBundle | null,
): Promise<AdminPageDto> {
  const id = input.id
  const contentLanguage = resolveContentLanguage(input.contentLanguage)
  const slug = resolveSlug(input.slug, input.title, { entity: 'page' })
  const existing = findEntityMetaById(db, 'page', id)
  assertPageOr404(existing)
  const now = new Date()
  try {
    const updated = updateEntityWithSlug(db, {
      entityType: 'page',
      id,
      slug,
      slugChanged: existing.slug !== slug,
      patch: {
        ...mergedMetaPatch(input, existing, slug, contentLanguage, now),
        showFriends: input.showFriends ?? existing.showFriends,
      },
    })
    if (updated === null) {
      throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: 'page' }))
    }
    invalidateContent({ entity: 'page' }, isLive(updated) ? pageOgTarget(updated, settings) : null)
    rescheduleScheduledPublish()
    return toAdminPageDto(updated)
  } catch (err) {
    rethrowSlugConflict(err, 'page', slug)
  }
}

export async function restorePageMeta(
  db: Database,
  id: number,
): Promise<{ restored: boolean; warningDescriptors?: ErrorMessageDescriptor[] }> {
  const meta = findEntityMetaById(db, 'page', id)
  assertPageOr404(meta)
  const result = restoreEntityReclaimingSlug(db, 'page', id)
  if (!result.restored || result.meta === null) {
    return { restored: result.restored }
  }
  const slugWarnings = restoreSlugWarningDescriptors('page', result.meta.slug, result)
  invalidateContent({ entity: 'page' })
  rescheduleScheduledPublish()
  return {
    restored: result.restored,
    ...(slugWarnings.length === 0 ? {} : { warningDescriptors: slugWarnings }),
  }
}

export async function unpublishPageMeta(
  db: Database,
  id: number,
  settings: BlogSettingsBundle | null,
): Promise<{ unpublished: boolean; dto: AdminPageDto }> {
  return unpublishMetaById(
    db,
    'page',
    id,
    assertPageOr404,
    (_db, meta) => toAdminPageDto(meta),
    (_db, meta) => invalidateContent({ entity: 'page' }, isLive(meta) ? pageOgTarget(meta, settings) : null),
  )
}

export const pageRevisionLifecycle: RevisionLifecycle<PageMetaRow, Page> = {
  entityType: 'page',
  findMetaById(db, id) {
    return findEntityMetaById(db, 'page', id)
  },
  findPublicMetaBySlug(db, slug) {
    return findPublicEntityMetaBySlug(db, 'page', slug)
  },
  assertAccess(meta) {
    assertPageOr404(meta)
  },
  canPreviewDraft: canPreviewPageDraft,
  projectPreview: toCmsPage,
  recordForceOverwrite(entry) {
    recordForceOverwriteAudit(getLogger('audit.cms.pages'), 'pageMetaId', entry)
  },
  async afterPublish(_db, meta, _body, _warnings, settings) {
    invalidateContent({ entity: 'page' }, pageOgTarget(meta, settings))
  },
}

export function savePageBody(
  db: Database,
  input: SaveBodyInput,
  mode: 'draft' | 'publish',
  actor: Actor,
): Promise<SaveBodyOutcome> {
  return saveBody(db, pageRevisionLifecycle, input, mode, actor)
}

export function loadPageDraftPreview(
  db: Database,
  slug: string,
  actor: Actor,
): Promise<DraftPreviewResult<Page> | null> {
  return loadDraftPreviewBySlug(db, pageRevisionLifecycle, slug, actor)
}
