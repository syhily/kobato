import type { AdminPageDetailDto, AdminPageDto } from '@kobato/api/contracts/admin/pages'
import type { AdminPostDetailDto, AdminPostDto } from '@kobato/api/contracts/admin/posts'
import type { AdminRevisionDto } from '@kobato/api/contracts/admin/revision'
import type { Database } from '@kobato/db/sqlite/database'
import type { PostListFilters } from '@kobato/db/sqlite/operations/content/entity-list'
import type { EntityType } from '@kobato/db/sqlite/target'
import type { Actor } from '@kobato/server/domains/identity/types'

import { hasMoreAfterOffset } from '@kobato/api/floor/catalog/listing'
import { countPostMetas, listPostMetas } from '@kobato/db/sqlite/operations/content/entity-list'
import { findEntityMetaById } from '@kobato/db/sqlite/operations/content/entity-meta'
import { listRevisions } from '@kobato/db/sqlite/operations/content/entity-revision'
import { findTagNamesByPostId } from '@kobato/db/sqlite/operations/taxonomy/tag'
import { ENTITY_META_POLICIES, assertPageAccess, assertPostAccess } from '@kobato/server/domains/publishing/policy'
import {
  loadRevisionPairDtos,
  resolveCategoryName,
  toAdminPostDto,
  toAdminRevisionDto,
} from '@kobato/server/domains/publishing/projection'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

interface AdminPostsSummary {
  draftCount: number
  publishedCount: number
  recentDrafts: { id: string; title: string; updatedAtIso: string }[]
  recentPublished: { id: string; title: string; updatedAtIso: string }[]
}

const RECENT_DRAFTS_LIMIT = 5
const RECENT_PUBLISHED_LIMIT = 5

export async function getPostsSummaryForAdmin(db: Database, actor: Actor): Promise<AdminPostsSummary> {
  const authorId = actor.id
  const [draftCount, publishedCount, recentDraftRows, recentPublishedRows] = await Promise.all([
    countPostMetas(db, { authorId, deletedStatus: 'normal', lifecycle: 'draft' }),
    countPostMetas(db, { authorId, deletedStatus: 'normal', lifecycle: 'published' }),
    listPostMetas(db, {
      authorId,
      deletedStatus: 'normal',
      lifecycle: 'draft',
      sortBy: 'updatedAt',
      sortOrder: 'desc',
      limit: RECENT_DRAFTS_LIMIT,
    }),
    listPostMetas(db, {
      authorId,
      deletedStatus: 'normal',
      lifecycle: 'published',
      sortBy: 'publishedAt',
      sortOrder: 'desc',
      limit: RECENT_PUBLISHED_LIMIT,
    }),
  ])
  return {
    draftCount,
    publishedCount,
    recentDrafts: recentDraftRows.map((row) => ({
      id: String(row.id),
      title: row.title,
      updatedAtIso: row.updatedAt.toISOString(),
    })),
    recentPublished: recentPublishedRows.map((row) => ({
      id: String(row.id),
      title: row.title,
      updatedAtIso: row.publishedAt?.toISOString() ?? row.updatedAt.toISOString(),
    })),
  }
}

export function listEntitiesForAdmin(
  db: Database,
  kind: 'post',
  filters: PostListFilters,
  actor: Actor,
): Promise<{ posts: AdminPostDto[]; total: number; hasMore: boolean }>
export function listEntitiesForAdmin(
  db: Database,
  kind: 'page',
  filters: PostListFilters,
  actor: Actor,
): Promise<{ pages: AdminPageDto[]; total: number; hasMore: boolean }>
export function listEntitiesForAdmin(
  db: Database,
  kind: EntityType,
  filters: PostListFilters,
  actor: Actor,
):
  | Promise<{ posts: AdminPostDto[]; total: number; hasMore: boolean }>
  | Promise<{ pages: AdminPageDto[]; total: number; hasMore: boolean }> {
  return kind === 'post' ? listPostPage(db, filters, actor) : listPagePage(db, filters)
}

async function listPostPage(
  db: Database,
  filters: PostListFilters,
  actor: Actor,
): Promise<{ posts: AdminPostDto[]; total: number; hasMore: boolean }> {
  const policy = ENTITY_META_POLICIES.post
  const scopedFilters: PostListFilters = actor.role !== 'admin' ? { ...filters, authorId: actor.id } : filters
  const { rows, total, offset } = await policy.listPage(db, scopedFilters)
  if (rows.length === 0) {
    return { posts: [], total, hasMore: false }
  }
  const posts = await policy.listAdminDtos(db, rows)
  return { posts, total, hasMore: hasMoreAfterOffset(offset, rows.length, total) }
}

async function listPagePage(
  db: Database,
  filters: PostListFilters,
): Promise<{ pages: AdminPageDto[]; total: number; hasMore: boolean }> {
  const policy = ENTITY_META_POLICIES.page
  const { rows, total, offset } = await policy.listPage(db, filters)
  if (rows.length === 0) {
    return { pages: [], total, hasMore: false }
  }
  const pages = await policy.listAdminDtos(db, rows)
  return { pages, total, hasMore: hasMoreAfterOffset(offset, rows.length, total) }
}

export function getEntityDetailForAdmin(
  db: Database,
  kind: 'post',
  id: number,
  actor: Actor,
): Promise<AdminPostDetailDto>
export function getEntityDetailForAdmin(
  db: Database,
  kind: 'page',
  id: number,
  actor: Actor,
): Promise<AdminPageDetailDto>
export function getEntityDetailForAdmin(
  db: Database,
  kind: EntityType,
  id: number,
  actor: Actor,
): Promise<AdminPostDetailDto | AdminPageDetailDto> {
  return kind === 'post' ? getPostDetail(db, id, actor) : getPageDetail(db, id)
}

async function getPostDetail(db: Database, id: number, actor: Actor): Promise<AdminPostDetailDto> {
  const meta = findEntityMetaById(db, 'post', id)
  assertPostAccess(meta, actor)
  const [revisions, tagNames, categoryName] = await Promise.all([
    loadRevisionPairDtos(db, 'post', meta),
    findTagNamesByPostId(db, meta.id),
    resolveCategoryName(db, meta.categoryId),
  ])
  return { post: toAdminPostDto(meta, { tags: tagNames, categoryName }), ...revisions }
}

async function getPageDetail(db: Database, id: number): Promise<AdminPageDetailDto> {
  const policy = ENTITY_META_POLICIES.page
  const meta = findEntityMetaById(db, 'page', id)
  if (meta === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: 'page' }))
  }
  const [dto, pair] = await Promise.all([policy.toAdminDto(db, meta), loadRevisionPairDtos(db, 'page', meta)])
  return { page: dto, ...pair }
}

export async function listEntityRevisionsForAdmin(
  db: Database,
  kind: EntityType,
  id: number,
  actor: Actor,
): Promise<AdminRevisionDto[]> {
  if (kind === 'post') {
    assertPostAccess(findEntityMetaById(db, 'post', id), actor)
  } else {
    assertPageAccess(findEntityMetaById(db, 'page', id))
  }
  const rows = await listRevisions(db, kind, id)
  return rows.map(toAdminRevisionDto)
}
