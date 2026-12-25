import type { AdminPageDetailDto, AdminPageDto } from '@kobato/api/contracts/admin/pages'
import type { AdminPostDetailDto, AdminPostDto } from '@kobato/api/contracts/admin/posts'
import type { AdminRevisionDto } from '@kobato/api/contracts/admin/revision'
import type { Database } from '@kobato/db/sqlite/database'
import type { Actor } from '@kobato/server/domains/identity/types'

import { hasMoreAfterOffset } from '@kobato/api/floor/catalog/listing'
import {
  countPageMetas,
  countPostMetas,
  type EntityListFiltersBase,
  listPageMetas,
  listPostMetas,
  type PostListFilters,
} from '@kobato/db/sqlite/operations/content/entity-list'
import { findEntityMetaById } from '@kobato/db/sqlite/operations/content/entity-meta'
import { listRevisions } from '@kobato/db/sqlite/operations/content/entity-revision'
import { findCategoryNamesByIds } from '@kobato/db/sqlite/operations/taxonomy/category'
import { findTagNamesByPostId, findTagNamesByPostIds } from '@kobato/db/sqlite/operations/taxonomy/tag'
import { assertOwnPostOr404 } from '@kobato/server/domains/publishing/access'
import { loadEngagementByOwnerIds } from '@kobato/server/domains/publishing/admin-list'
import {
  loadRevisionPairDtos,
  resolveCategoryName,
  toAdminPageDto,
  toAdminPostDto,
  toAdminRevisionDto,
} from '@kobato/server/domains/publishing/projection'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

interface AdminPostsListResult {
  posts: AdminPostDto[]
  total: number
  hasMore: boolean
}

interface AdminPostsSummary {
  draftCount: number
  publishedCount: number
  recentDrafts: { id: string; title: string; updatedAtIso: string }[]
  recentPublished: { id: string; title: string; updatedAtIso: string }[]
}

const RECENT_DRAFTS_LIMIT = 5
const RECENT_PUBLISHED_LIMIT = 5
const DEFAULT_ADMIN_LIST_LIMIT = 20

export async function listPostsForAdmin(
  db: Database,
  filters: PostListFilters,
  actor: Actor,
): Promise<AdminPostsListResult> {
  const scopedFilters: PostListFilters = actor.role !== 'admin' ? { ...filters, authorId: actor.id } : filters
  const limit = scopedFilters.limit ?? DEFAULT_ADMIN_LIST_LIMIT
  const offset = scopedFilters.offset ?? 0
  const [rows, total] = await Promise.all([
    listPostMetas(db, { ...scopedFilters, limit, offset }),
    countPostMetas(db, scopedFilters),
  ])
  if (rows.length === 0) {
    return { posts: [], total, hasMore: false }
  }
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
  const posts = rows.map((row) =>
    toAdminPostDto(row, {
      ...engagement.get(row.id),
      tags: tagMap.get(row.id) ?? [],
      categoryName: (row.categoryId !== null ? categoryMap.get(row.categoryId) : undefined) ?? '',
    }),
  )
  return { posts, total, hasMore: hasMoreAfterOffset(offset, rows.length, total) }
}

export async function getPostDetailForAdmin(db: Database, id: number, actor: Actor): Promise<AdminPostDetailDto> {
  const meta = findEntityMetaById(db, 'post', id)
  assertOwnPostOr404(meta, actor)
  const [revisions, tagNames, categoryName] = await Promise.all([
    loadRevisionPairDtos(db, 'post', meta),
    findTagNamesByPostId(db, meta.id),
    resolveCategoryName(db, meta.categoryId),
  ])
  return {
    post: toAdminPostDto(meta, { tags: tagNames, categoryName }),
    ...revisions,
  }
}

export async function listPostRevisionsForAdmin(db: Database, id: number, actor: Actor): Promise<AdminRevisionDto[]> {
  const meta = findEntityMetaById(db, 'post', id)
  assertOwnPostOr404(meta, actor)
  const rows = await listRevisions(db, 'post', id)
  return rows.map(toAdminRevisionDto)
}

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

interface AdminPagesListResult {
  pages: AdminPageDto[]
  total: number
  hasMore: boolean
}

const DEFAULT_PAGE_LIST_LIMIT = 100

export async function listPagesForAdmin(
  db: Database,
  filters: EntityListFiltersBase = {},
): Promise<AdminPagesListResult> {
  const limit = filters.limit ?? DEFAULT_PAGE_LIST_LIMIT
  const offset = filters.offset ?? 0
  const [rows, total] = await Promise.all([
    listPageMetas(db, { ...filters, limit, offset }),
    countPageMetas(db, filters),
  ])
  if (rows.length === 0) {
    return { pages: [], total, hasMore: false }
  }
  const engagement = await loadEngagementByOwnerIds(
    db,
    'page',
    rows.map((row) => row.id),
  )
  const pages = rows.map((row) => toAdminPageDto(row, engagement.get(row.id)))
  return { pages, total, hasMore: hasMoreAfterOffset(offset, rows.length, total) }
}

export async function getPageDetailForAdmin(db: Database, id: number): Promise<AdminPageDetailDto> {
  const meta = findEntityMetaById(db, 'page', id)
  if (meta === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: 'page' }))
  }
  const revisions = await loadRevisionPairDtos(db, 'page', meta)
  return {
    page: toAdminPageDto(meta),
    ...revisions,
  }
}

export async function listPageRevisionsForAdmin(db: Database, id: number): Promise<AdminRevisionDto[]> {
  if (findEntityMetaById(db, 'page', id) === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: 'page' }))
  }
  const rows = await listRevisions(db, 'page', id)
  return rows.map(toAdminRevisionDto)
}
