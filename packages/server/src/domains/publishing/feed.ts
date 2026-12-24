import type { Post, PostVisibilityOptions } from '@kobato/api/floor/catalog/model'
import type { Database } from '@kobato/db/sqlite/database'

import { listPublicPostMetas } from '@kobato/db/sqlite/operations/content/post'
import { listFeedPosts } from '@kobato/server/domains/publishing/projection'
import { buildPublicPostFilters } from '@kobato/server/domains/publishing/public-query'

export async function listPublicPostsWithContent(
  db: Database,
  options?: PostVisibilityOptions & {
    categoryId?: number
    tag?: string
    sortBy?: 'publishedAt' | 'updatedAt'
    limit?: number
  },
): Promise<Post[]> {
  const filters = buildPublicPostFilters(options)
  const metas = await listPublicPostMetas(db, {
    ...filters,
    categoryId: options?.categoryId,
    tag: options?.tag,
    sortBy: options?.sortBy,
    limit: options?.limit,
  })
  return listFeedPosts(db, metas)
}

export interface FeedPostSelection {
  category?: string
  tag?: string
  limit?: number
}

export interface FeedTaxonomyResolvers {
  resolveCategory: (db: Database, value: string) => Promise<{ id: number } | null>
  resolveTag: (db: Database, value: string) => Promise<{ name: string } | null>
}

export async function selectFeedPosts(
  db: Database,
  options: FeedPostSelection,
  resolvers: FeedTaxonomyResolvers,
): Promise<Post[]> {
  const visibility = {
    includeHidden: true,
    includeScheduled: false,
    limit: options.limit,
  }

  if (options.category !== undefined) {
    const category = await resolvers.resolveCategory(db, options.category)
    if (category === null) {
      return []
    }
    return listPublicPostsWithContent(db, { ...visibility, categoryId: category.id })
  }

  if (options.tag !== undefined) {
    const tag = await resolvers.resolveTag(db, options.tag)
    if (tag === null) {
      return []
    }
    return listPublicPostsWithContent(db, { ...visibility, tag: tag.name })
  }

  return listPublicPostsWithContent(db, visibility)
}
