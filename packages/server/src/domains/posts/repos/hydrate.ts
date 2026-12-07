import type { Post, PostVisibilityOptions } from '@kobato/api/floor/catalog/model'
import type { Database } from '@kobato/db/sqlite/database'
import type { PublicPostFilters } from '@kobato/db/sqlite/operations/content/post'
import type { PostMetaRow } from '@kobato/db/sqlite/types'

import { hydratePublishedRevisions } from '@kobato/db/sqlite/operations/content/entity-revision'
import { findCategoryNamesByIds } from '@kobato/db/sqlite/operations/taxonomy/category'
import { findTagNamesByPostIds } from '@kobato/db/sqlite/operations/taxonomy/tag'
import { hydrateImageRefs } from '@kobato/server/domains/images/services/enhance'
import { toCmsPost } from '@kobato/server/domains/posts/descriptor'

export async function hydratePostImages(
  db: Database,
  posts: { cover: string; coverThumbhash?: string }[],
): Promise<void> {
  await hydrateImageRefs(
    db,
    posts,
    (p) => p.cover,
    (p, lookup) => {
      p.coverThumbhash = lookup?.thumbhash
      if (lookup?.publicUrl != null) {
        p.cover = lookup.publicUrl
      }
    },
  )
}

export function buildPublicPostFilters(
  options?: PostVisibilityOptions,
): Omit<PublicPostFilters, 'sortBy' | 'limit' | 'offset'> {
  return {
    includeHidden: options?.includeHidden ?? false,
    includeScheduled: options?.includeScheduled ?? false,
  }
}

export interface HydratePostListOptions {
  revision?: 'none' | 'published'
  images?: boolean
  tags?: boolean
}

export async function hydratePostList(
  db: Database,
  metas: PostMetaRow[],
  options: HydratePostListOptions = {},
): Promise<Post[]> {
  if (metas.length === 0) {
    return []
  }
  const [revisions, tagMap, categoryMap] = await Promise.all([
    options.revision === 'published' ? hydratePublishedRevisions(db, metas) : null,
    options.tags === false
      ? new Map<number, string[]>()
      : findTagNamesByPostIds(
          db,
          metas.map((m) => m.id),
        ),
    findCategoryNamesByIds(
      db,
      metas.map((m) => m.categoryId).filter((id): id is number => id !== null),
    ),
  ])
  const posts = metas.map((meta) => {
    const revision =
      revisions === null || meta.publishedRevisionId === null ? null : (revisions.get(meta.publishedRevisionId) ?? null)
    return toCmsPost(meta, revision, {
      tags: tagMap.get(meta.id) ?? [],
      categoryName: categoryMap.get(meta.categoryId ?? -1) ?? '',
    })
  })
  if (options.images !== false) {
    await hydratePostImages(db, posts)
  }
  return posts
}
