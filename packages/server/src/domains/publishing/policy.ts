import type { AdminPageDto } from '@kobato/api/contracts/admin/pages'
import type { AdminPostDto } from '@kobato/api/contracts/admin/posts'
import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { Page, Post } from '@kobato/api/floor/catalog/model'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { EntityMetaInsert, EntityMetaPatch, EntityMetaRow } from '@kobato/db/sqlite/operations/content/entity-meta'
import type { EntityType } from '@kobato/db/sqlite/target'
import type { ContentRow, PageMetaRow, PostMetaRow } from '@kobato/db/sqlite/types'
import type { Actor } from '@kobato/server/domains/identity/types'
import type { ForceOverwriteEntry } from '@kobato/server/domains/publishing/lifecycle'
import type { ContentMetaWriteFields } from '@kobato/server/domains/publishing/meta-fields'
import type { OgWarmTarget } from '@kobato/server/domains/publishing/types'

import { hasAtLeast } from '@kobato/api/floor/auth/roles'
import { runInTransaction } from '@kobato/db/sqlite/database'
import {
  type PostListFilters,
  countPageMetas,
  countPostMetas,
  listPageMetas,
  listPostMetas,
} from '@kobato/db/sqlite/operations/content/entity-list'
import {
  findPublicEntityMetaBySlug,
  insertEntityMetaRow,
  updateEntityMetaRow,
} from '@kobato/db/sqlite/operations/content/entity-meta'
import { findContentById } from '@kobato/db/sqlite/operations/content/entity-revision'
import { removePostSearchIndex, upsertPostSearchIndex } from '@kobato/db/sqlite/operations/content/post-search'
import { assertSlugAvailable, insertSlugRegistryRow } from '@kobato/db/sqlite/operations/content/slug-registry'
import { findCategoryById, findCategoryNamesByIds } from '@kobato/db/sqlite/operations/taxonomy/category'
import { findTagNamesByPostId, findTagNamesByPostIds } from '@kobato/db/sqlite/operations/taxonomy/tag'
import { enqueuePostWebmentionOutbox } from '@kobato/server/domains/engagement/service'
import { canEditPost } from '@kobato/server/domains/identity/types'
import { loadEngagementByOwnerIds } from '@kobato/server/domains/publishing/admin-list'
import { runEntitySlugUpdate, syncPostTagsInTx } from '@kobato/server/domains/publishing/entity-store'
import { recordForceOverwriteAudit } from '@kobato/server/domains/publishing/lifecycle'
import { isLive, isPromoted } from '@kobato/server/domains/publishing/live-gate'
import { mergedMetaPatch } from '@kobato/server/domains/publishing/meta-fields'
import {
  resolveCategoryName,
  toAdminPageDto,
  toAdminPostDto,
  toCmsPage,
  toCmsPost,
} from '@kobato/server/domains/publishing/projection'
import { indexPostFromRevision } from '@kobato/server/domains/publishing/search-index'
import { invalidateContent } from '@kobato/server/domains/publishing/service'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { computeBodyText } from '@kobato/server/infra/lexical/lexical-projection'
import { getLogger } from '@kobato/server/infra/logger'
import { resolveSlug } from '@kobato/server/infra/slug/resolve'

const log = getLogger('posts.mutations')

const INDEX_FAILURE_WARNING: ErrorMessageDescriptor = {
  messageKey: 'content.warning.searchIndexFailed',
}

const POST_PUBLISH_HOOK_WARNING: ErrorMessageDescriptor = {
  messageKey: 'content.warning.publishHookFailed',
}

export interface PostEntityMetaInput extends ContentMetaWriteFields {
  visible?: boolean
  pinnedAt?: Date | null
  categoryId?: number | null
  tags?: string[]
  alias?: string[]
}

export interface PageEntityMetaInput extends ContentMetaWriteFields {
  showFriends?: boolean
}

export type SpecificMetaInputFor<K extends EntityType> = K extends 'post' ? PostEntityMetaInput : PageEntityMetaInput

export type AdminDtoFor<K extends EntityType> = K extends 'post' ? AdminPostDto : AdminPageDto
export type CmsModelFor<K extends EntityType> = K extends 'post' ? Post : Page

export interface EntityMetaPolicy<T extends EntityType> {
  kind: T
  tagSeeds(input: SpecificMetaInputFor<T>): { name: string; slug: string }[] | undefined
  assertAccess: (meta: EntityMetaRow<T> | null, actor: Actor) => asserts meta is EntityMetaRow<T>
  insertWithSlug(
    db: Database,
    values: EntityMetaInsert<T>,
    slug: string,
    tagSeeds: { name: string; slug: string }[] | undefined,
  ): EntityMetaRow<T>
  updateWithSlug(
    db: Database,
    id: number,
    patch: EntityMetaPatch<T>,
    slug: string,
    slugChanged: boolean,
    tagSeeds: { name: string; slug: string }[] | undefined,
  ): EntityMetaRow<T> | null
  assertValidAssociations(db: Database, input: SpecificMetaInputFor<T>): Promise<void>
  recordForceOverwrite(entry: ForceOverwriteEntry<EntityMetaRow<T>>): void
  canPreviewDraft(actor: Actor, meta: { authorId: number | null }): boolean
  buildCreateValues(
    input: SpecificMetaInputFor<T>,
    resolved: { slug: string; contentLanguage: string | null | undefined; now: Date },
    actor: Actor,
    authorIdOverride: number | null | undefined,
  ): EntityMetaInsert<T>
  buildUpdatePatch(
    input: SpecificMetaInputFor<T>,
    resolved: { slug: string; contentLanguage: string | null | undefined; now: Date },
    existing: EntityMetaRow<T>,
  ): EntityMetaPatch<T>
  toAdminDto(db: Database, meta: EntityMetaRow<T>): Promise<AdminDtoFor<T>>
  listAdminDtos(db: Database, rows: (EntityMetaRow<T> & { authorName?: string | null })[]): Promise<AdminDtoFor<T>[]>
  listPage(
    db: Database,
    filters: PostListFilters,
  ): Promise<{
    rows: (EntityMetaRow<T> & { authorName?: string | null })[]
    total: number
    limit: number
    offset: number
  }>
  findPublicMetaBySlug(db: Database, slug: string): EntityMetaRow<T> | null
  toCmsPreview(meta: EntityMetaRow<T>, revision: ContentRow | null): CmsModelFor<T>
  ogTarget(
    meta: { slug: string; title: string; summary: string; cover: string },
    settings: BlogSettingsBundle | null,
  ): OgWarmTarget | null
  onMetaChange(
    db: Database,
    meta: EntityMetaRow<T>,
    event: 'create' | 'update' | 'unpublish',
    settings: BlogSettingsBundle | null,
  ): Promise<void>
  onPublished(
    db: Database,
    meta: EntityMetaRow<T>,
    body: LexicalEditorState,
    warnings: ErrorMessageDescriptor[],
    settings: BlogSettingsBundle | null,
  ): Promise<void>
  onRestored(
    db: Database,
    meta: EntityMetaRow<T>,
    publishedRevision: ContentRow | null,
  ): Promise<ErrorMessageDescriptor | undefined>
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

async function loadPostExtras(db: Database, meta: PostMetaRow): Promise<{ tags: string[]; categoryName: string }> {
  const [tags, categoryName] = await Promise.all([
    findTagNamesByPostId(db, meta.id),
    resolveCategoryName(db, meta.categoryId),
  ])
  return { tags, categoryName }
}

export function assertPostAccess(meta: PostMetaRow | null, actor: Actor): asserts meta is PostMetaRow {
  if (meta === null || !canEditPost(actor, meta)) {
    throw new DomainError('NOT_FOUND')
  }
}

export function assertPageAccess(meta: PageMetaRow | null, _actor?: Actor): asserts meta is PageMetaRow {
  if (meta === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: 'page' }))
  }
}

const postPolicy: EntityMetaPolicy<'post'> = {
  kind: 'post',
  tagSeeds: (input) =>
    (input.tags ?? []).map((name) => ({ name, slug: resolveSlug(undefined, name, { entity: 'taxonomy' }) })),
  recordForceOverwrite: (entry) => {
    recordForceOverwriteAudit(getLogger('audit.cms.posts'), 'postMetaId', entry)
  },
  insertWithSlug: (db, values, slug, tagSeeds) =>
    runInTransaction(db, (tx): PostMetaRow => {
      assertSlugAvailable(tx, 'post', slug)
      const row = insertEntityMetaRow(tx, { entityType: 'post', values })
      syncPostTagsInTx(tx, row.id, tagSeeds ?? [])
      insertSlugRegistryRow(tx, 'post', slug, row.id)
      return row
    }),
  updateWithSlug: (db, id, patch, slug, slugChanged, tagSeeds) =>
    runEntitySlugUpdate(db, { entityType: 'post', id, slug, slugChanged }, (tx) => {
      const row = updateEntityMetaRow(tx, { entityType: 'post', id, patch })
      if (row !== null) {
        syncPostTagsInTx(tx, id, tagSeeds ?? [])
      }
      return row
    }),
  async assertValidAssociations(db, input) {
    if (input.categoryId != null && (await findCategoryById(db, input.categoryId)) === null) {
      throw new DomainError('BAD_REQUEST', descriptorFor('content.error.categoryNotFound'))
    }
  },
  assertAccess: assertPostAccess,
  canPreviewDraft: (actor, meta) => hasAtLeast(actor.role, 'author') && canEditPost(actor, meta),
  buildCreateValues(input, resolved, actor, authorIdOverride) {
    return {
      slug: resolved.slug,
      title: input.title,
      summary: input.summary ?? '',
      cover: input.cover ?? '',
      og: input.og ?? null,
      published: false,
      commentsEnabled: input.commentsEnabled ?? true,
      webmentionsEnabled: input.webmentionsEnabled ?? true,
      showToc: input.showToc ?? false,
      showUpdated: input.showUpdated ?? false,
      contentLanguage: resolved.contentLanguage ?? null,
      publishedAt: input.publishedAt ?? resolved.now,
      authorId: actor.role !== 'admin' ? actor.id : (authorIdOverride ?? actor.id),
      visible: input.visible ?? true,
      pinnedAt: input.pinnedAt === undefined ? null : input.pinnedAt,
      categoryId: input.categoryId ?? null,
      alias: input.alias ?? [],
    }
  },
  buildUpdatePatch(input, resolved, existing) {
    return {
      ...mergedMetaPatch(input, existing, resolved.slug, resolved.contentLanguage, resolved.now),
      visible: input.visible ?? existing.visible,
      pinnedAt:
        input.pinnedAt === undefined
          ? existing.pinnedAt
          : input.pinnedAt === null
            ? null
            : (existing.pinnedAt ?? input.pinnedAt),
      categoryId: input.categoryId === undefined ? existing.categoryId : input.categoryId,
      alias: input.alias ?? existing.alias,
    }
  },
  async toAdminDto(db, meta) {
    return toAdminPostDto(meta, await loadPostExtras(db, meta))
  },
  findPublicMetaBySlug: (db, slug) => findPublicEntityMetaBySlug(db, 'post', slug),
  async listAdminDtos(db, rows) {
    const [engagement, tagMap, categoryMap] = await Promise.all([
      loadEngagementByOwnerIds(
        db,
        'post',
        rows.map((row) => row.id),
      ),
      findTagNamesByPostIds(
        db,
        rows.map((row) => row.id),
      ),
      findCategoryNamesByIds(
        db,
        rows.map((row) => row.categoryId).filter((id): id is number => id !== null),
      ),
    ])
    return rows.map((row) =>
      toAdminPostDto(row, {
        ...engagement.get(row.id),
        tags: tagMap.get(row.id) ?? [],
        categoryName: (row.categoryId !== null ? categoryMap.get(row.categoryId) : undefined) ?? '',
      }),
    )
  },
  async listPage(db, filters) {
    const limit = filters.limit ?? 20
    const offset = filters.offset ?? 0
    const [rows, total] = await Promise.all([
      listPostMetas(db, { ...filters, limit, offset }),
      countPostMetas(db, filters),
    ])
    return { rows, total, limit, offset }
  },
  toCmsPreview: (meta, revision) => toCmsPost(meta, revision),
  ogTarget: (meta) => ({ slug: meta.slug, title: meta.title, summary: meta.summary, cover: meta.cover }),
  async onMetaChange(db, meta, event) {
    if ((event === 'create' || event === 'update') && !isPromoted(meta)) {
      return
    }
    invalidateContent({ entity: 'post' }, isLive(meta) ? postPolicy.ogTarget(meta, null) : null)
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
  },
  async onPublished(db, meta, body, warnings, settings) {
    invalidateContent({ entity: 'post' }, this.ogTarget(meta, settings))
    const warning = await indexPostRecord(db, meta.id, { kind: 'body', body })
    if (warning !== undefined) {
      warnings.push(warning)
    }
    try {
      await enqueuePostWebmentionOutbox(db, meta.slug, body, meta.publishedAt, settings, undefined)
    } catch (err) {
      log.warn('post publish hook failed', { postId: meta.id, error: err })
      warnings.push(POST_PUBLISH_HOOK_WARNING)
    }
  },
  async onRestored(db, meta, publishedRevision) {
    invalidateContent({ entity: 'post' })
    if (isPromoted(meta) && publishedRevision !== null) {
      return indexPostRecord(db, meta.id, { kind: 'revision', revision: publishedRevision })
    }
    return undefined
  },
}

const pagePolicy: EntityMetaPolicy<'page'> = {
  kind: 'page',
  tagSeeds: () => undefined,
  recordForceOverwrite: (entry) => {
    recordForceOverwriteAudit(getLogger('audit.cms.pages'), 'pageMetaId', entry)
  },
  insertWithSlug: (db, values, slug) =>
    runInTransaction(db, (tx): PageMetaRow => {
      assertSlugAvailable(tx, 'page', slug)
      const row = insertEntityMetaRow(tx, { entityType: 'page', values })
      insertSlugRegistryRow(tx, 'page', slug, row.id)
      return row
    }),
  updateWithSlug: (db, id, patch, slug, slugChanged) =>
    runEntitySlugUpdate(db, { entityType: 'page', id, slug, slugChanged }, (tx) =>
      updateEntityMetaRow(tx, { entityType: 'page', id, patch }),
    ),
  assertValidAssociations: () => Promise.resolve(),
  assertAccess: assertPageAccess,
  canPreviewDraft: (actor) => actor.role === 'admin',
  buildCreateValues(input, resolved, actor) {
    return {
      slug: resolved.slug,
      title: input.title,
      summary: input.summary ?? '',
      cover: input.cover ?? '',
      og: input.og ?? null,
      published: false,
      commentsEnabled: input.commentsEnabled ?? true,
      webmentionsEnabled: input.webmentionsEnabled ?? true,
      showToc: input.showToc ?? false,
      showUpdated: input.showUpdated ?? false,
      contentLanguage: resolved.contentLanguage ?? null,
      publishedAt: input.publishedAt ?? resolved.now,
      authorId: actor.id,
      showFriends: input.showFriends ?? false,
    }
  },
  buildUpdatePatch(input, resolved, existing) {
    return {
      ...mergedMetaPatch(input, existing, resolved.slug, resolved.contentLanguage, resolved.now),
      showFriends: input.showFriends ?? existing.showFriends,
    }
  },
  toAdminDto: (_db, meta) => Promise.resolve(toAdminPageDto(meta)),
  findPublicMetaBySlug: (db, slug) => findPublicEntityMetaBySlug(db, 'page', slug),
  async listAdminDtos(db, rows) {
    const engagement = await loadEngagementByOwnerIds(
      db,
      'page',
      rows.map((row) => row.id),
    )
    return rows.map((row) => toAdminPageDto(row, engagement.get(row.id)))
  },
  async listPage(db, filters) {
    const limit = filters.limit ?? 100
    const offset = filters.offset ?? 0
    const [rows, total] = await Promise.all([
      listPageMetas(db, { ...filters, limit, offset }),
      countPageMetas(db, filters),
    ])
    return { rows, total, limit, offset }
  },
  toCmsPreview: (meta, revision) => toCmsPage(meta, revision),
  ogTarget: (meta, settings) => ({
    slug: meta.slug,
    title: meta.title,
    summary: meta.summary || settings?.siteIdentity?.description || '',
    cover: meta.cover,
  }),
  onMetaChange(_db, meta, _event, settings) {
    invalidateContent({ entity: 'page' }, isLive(meta) ? pagePolicy.ogTarget(meta, settings) : null)
    return Promise.resolve()
  },
  onPublished(_db, meta, _body, _warnings, settings) {
    invalidateContent({ entity: 'page' }, this.ogTarget(meta, settings))
    return Promise.resolve()
  },
  onRestored() {
    invalidateContent({ entity: 'page' })
    return Promise.resolve(undefined)
  },
}

export const ENTITY_META_POLICIES: { [K in EntityType]: EntityMetaPolicy<K> } = {
  post: postPolicy,
  page: pagePolicy,
}

export function entityMetaPolicy<K extends EntityType>(kind: K): EntityMetaPolicy<K> {
  return ENTITY_META_POLICIES[kind]
}
