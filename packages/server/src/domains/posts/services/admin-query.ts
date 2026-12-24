import type { AdminPostDetailDto, AdminPostDto } from '@kobato/api/contracts/admin/posts'
import type { AdminRevisionDto } from '@kobato/api/contracts/admin/revision'
import type { Database } from '@kobato/db/sqlite/database'
import type { PostMetaRow } from '@kobato/db/sqlite/types'
import type { ViewerIdentity } from '@kobato/server/domains/auth/rbac'

import { idFromString } from '@kobato/api/floor/utils/id'
import { countPostMetas, listPostMetas, type PostListFilters } from '@kobato/db/sqlite/operations/content/entity-list'
import { findEntityMetaById } from '@kobato/db/sqlite/operations/content/entity-meta'
import {
  findContentById,
  findLatestRevision,
  listRevisions,
} from '@kobato/db/sqlite/operations/content/entity-revision'
import { findCategoryNamesByIds } from '@kobato/db/sqlite/operations/taxonomy/category'
import { findTagNamesByPostId, findTagNamesByPostIds } from '@kobato/db/sqlite/operations/taxonomy/tag'
import { toAdminRevisionDto } from '@kobato/server/domains/content/projection'
import { listForAdmin } from '@kobato/server/domains/content/services/admin-list'
import { assertOwnPostOr404 } from '@kobato/server/domains/posts/mutations'
import { toAdminPostDto, resolveCategoryName } from '@kobato/server/domains/posts/projection'

export interface AdminPostsListResult {
  posts: AdminPostDto[]
  total: number
  hasMore: boolean
}

export interface AdminPostsSummary {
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
  filters: PostListFilters = {},
  viewer?: ViewerIdentity,
): Promise<AdminPostsListResult> {
  const scopedFilters: PostListFilters =
    viewer !== undefined && viewer.role !== 'admin' ? { ...filters, authorId: idFromString(viewer.id) } : filters
  const { items, total, hasMore } = await listForAdmin<
    PostListFilters,
    PostMetaRow & { authorName: string | null },
    { tags: string[]; categoryName: string },
    AdminPostDto
  >(db, {
    entityType: 'post',
    filters: scopedFilters,
    defaultLimit: DEFAULT_ADMIN_LIST_LIMIT,
    listRows: listPostMetas,
    countRows: countPostMetas,
    loadExtras: async (database, rows) => {
      const [tagMap, categoryMap] = await Promise.all([
        findTagNamesByPostIds(
          database,
          rows.map((row) => row.id),
        ),
        findCategoryNamesByIds(
          database,
          rows.map((row) => row.categoryId).filter((id): id is number => id !== null),
        ),
      ])
      return new Map(
        rows.map((row) => [
          row.id,
          {
            tags: tagMap.get(row.id) ?? [],
            categoryName: (row.categoryId !== null ? categoryMap.get(row.categoryId) : undefined) ?? '',
          },
        ]),
      )
    },
    toDto: (row, engagement, extras) => toAdminPostDto(row, { ...engagement, ...extras }),
  })
  return { posts: items, total, hasMore }
}

export async function getPostDetailForAdmin(
  db: Database,
  id: number,
  viewer?: ViewerIdentity,
): Promise<AdminPostDetailDto> {
  const meta = findEntityMetaById(db, 'post', id)
  assertOwnPostOr404(meta, viewer)
  const [latest, published, tagNames, categoryName] = await Promise.all([
    findLatestRevision(db, 'post', meta.id),
    meta.publishedRevisionId === null
      ? Promise.resolve(null)
      : Promise.resolve(findContentById(db, meta.publishedRevisionId)),
    findTagNamesByPostId(db, meta.id),
    resolveCategoryName(db, meta.categoryId),
  ])
  return {
    post: toAdminPostDto(meta, { tags: tagNames, categoryName }),
    latestRevision: latest === null ? null : toAdminRevisionDto(latest),
    publishedRevision: published === null ? null : toAdminRevisionDto(published),
  }
}

export async function listPostRevisionsForAdmin(
  db: Database,
  id: number,
  viewer?: ViewerIdentity,
): Promise<AdminRevisionDto[]> {
  const meta = findEntityMetaById(db, 'post', id)
  assertOwnPostOr404(meta, viewer)
  const rows = await listRevisions(db, 'post', id)
  return rows.map(toAdminRevisionDto)
}

export async function getPostsSummaryForAdmin(db: Database, authorId: number): Promise<AdminPostsSummary> {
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
