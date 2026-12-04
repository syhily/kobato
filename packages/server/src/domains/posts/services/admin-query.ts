import type { AdminPostDetailDto, AdminPostDto } from '@kobato/api/contracts/admin/posts'
import type { Database } from '@kobato/db/sqlite/database'
import type { ViewerIdentity } from '@kobato/server/domains/auth/rbac'

import { countPostMetas, listPostMetas, type PostListFilters } from '@kobato/db/sqlite/operations/content/entity-list'
import { makeEntityAdminQuery } from '@kobato/server/domains/content/entities/admin-query'
import { postDescriptor } from '@kobato/server/domains/posts/descriptor'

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

export const postAdminQuery = makeEntityAdminQuery(postDescriptor, {
  listMetas: listPostMetas,
  countMetas: countPostMetas,
})

export async function listPostsForAdmin(
  db: Database,
  filters: PostListFilters = {},
  viewer?: ViewerIdentity,
): Promise<AdminPostsListResult> {
  const { items, total, hasMore } = await postAdminQuery.listForAdmin(db, filters, viewer)
  return { posts: items, total, hasMore }
}

export async function getPostDetailForAdmin(
  db: Database,
  id: number,
  viewer?: ViewerIdentity,
): Promise<AdminPostDetailDto> {
  const { meta, latestRevision, publishedRevision } = await postAdminQuery.getDetailForAdmin(db, id, viewer)
  return { post: meta, latestRevision, publishedRevision }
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
