import type { ListingPostCard, Post, PostVisibilityOptions } from '@kobato/api/floor/catalog/model'
import type { Database } from '@kobato/db/sqlite/database'

import { idFromString } from '@kobato/api/floor/utils/id'
import {
  findLivePostWithRevisionBySlugOrAlias,
  listPostMetasBySlugs,
  listPublicPostMetas,
  type PublicPostFilters,
} from '@kobato/db/sqlite/operations/content/post'
import { findTagNamesByPostId } from '@kobato/db/sqlite/operations/taxonomy/tag'
import { queryMetadata } from '@kobato/server/domains/comments/services/likes'
import { isLive } from '@kobato/server/domains/content/schemas/live-gate'
import {
  hydratePostImages,
  listPostCards,
  resolveCategoryName,
  toCmsPost,
} from '@kobato/server/domains/posts/projection'

export type ListPublicPostsFilters = PublicPostFilters

export function buildPublicPostFilters(
  options?: PostVisibilityOptions,
): Omit<PublicPostFilters, 'sortBy' | 'limit' | 'offset'> {
  return {
    includeHidden: options?.includeHidden ?? false,
    includeScheduled: options?.includeScheduled ?? false,
  }
}

export async function findPostBySlug(db: Database, slug: string): Promise<Post | null> {
  const result = await findLivePostWithRevisionBySlugOrAlias(db, slug)
  if (result === null) {
    return null
  }
  const [tags, categoryName] = await Promise.all([
    findTagNamesByPostId(db, result.meta.id),
    resolveCategoryName(db, result.meta.categoryId),
  ])
  const post = toCmsPost(result.meta, result.revision, { tags, categoryName })
  await hydratePostImages(db, [post])
  return post
}

export async function listPublicPostCardsPaginated(
  db: Database,
  pageNum: number,
  pageSize: number,
  options?: PostVisibilityOptions & {
    sortBy?: 'publishedAt' | 'updatedAt'
    categoryId?: number
    tag?: string
    offset?: number
  },
): Promise<ListingPostCard[]> {
  const filters = buildPublicPostFilters(options)
  const offset = options?.offset ?? (pageNum - 1) * pageSize
  const metas = await listPublicPostMetas(db, {
    ...filters,
    sortBy: options?.sortBy,
    categoryId: options?.categoryId,
    tag: options?.tag,
    limit: pageSize,
    offset,
  })
  return listPostCards(db, metas)
}

export async function getClientPostsWithMetadata<PostLike extends { id: string }>(
  db: Database,
  posts: PostLike[],
  options: { likes: boolean; views: boolean; comments: boolean },
): Promise<(PostLike & { meta: { likes: number; views: number; comments: number } })[]> {
  if (posts.length === 0) {
    return []
  }
  const metas = await queryMetadata(
    db,
    posts.map((post) => ({ type: 'post' as const, ownerId: idFromString(post.id) })),
    options,
  )
  return posts.map((post) => {
    const key = `post:${post.id}`
    const meta = metas.get(key) ?? { likes: 0, views: 0, comments: 0, publicId: '' }
    return { ...post, meta: { likes: meta.likes, views: meta.views, comments: meta.comments } }
  })
}

export async function listPostCardsBySlugs(
  db: Database,
  slugs: readonly string[],
  options?: PostVisibilityOptions,
): Promise<ListingPostCard[]> {
  if (slugs.length === 0) {
    return []
  }
  const rows = await listPostMetasBySlugs(db, slugs)
  const filters = buildPublicPostFilters(options)
  const now = new Date()
  const liveRows = rows.filter((meta) => {
    const visible = filters.includeHidden || meta.visible
    const live = isLive(meta, { asOf: now, includeScheduled: filters.includeScheduled })
    return visible && live
  })
  const order = new Map(slugs.map((slug, index) => [slug, index]))
  liveRows.sort((a, b) => (order.get(a.slug) ?? 0) - (order.get(b.slug) ?? 0))
  return listPostCards(db, liveRows)
}
