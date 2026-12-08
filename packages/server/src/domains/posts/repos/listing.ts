import type { ListingPostCard, Post } from '@kobato/api/floor/catalog/model'
import type { Database } from '@kobato/db/sqlite/database'
import type { PostMetaRow } from '@kobato/db/sqlite/types'

import { hydratePublishedRevisions } from '@kobato/db/sqlite/operations/content/entity-revision'
import { findCategoryNamesByIds } from '@kobato/db/sqlite/operations/taxonomy/category'
import { findTagNamesByPostIds } from '@kobato/db/sqlite/operations/taxonomy/tag'
import { toCmsPost } from '@kobato/server/domains/posts/descriptor'
import { hydratePostImages } from '@kobato/server/domains/posts/repos/hydrate'
import { toClientPostFromMeta } from '@kobato/server/domains/posts/repos/shared'
import { toListingPostCard } from '@kobato/server/floor/catalog/projection'

async function categoryNameMapOf(db: Database, metas: readonly PostMetaRow[]): Promise<Map<number, string>> {
  return findCategoryNamesByIds(
    db,
    metas.map((meta) => meta.categoryId).filter((id): id is number => id !== null),
  )
}

export async function listPostCards(db: Database, metas: readonly PostMetaRow[]): Promise<ListingPostCard[]> {
  if (metas.length === 0) {
    return []
  }
  const categoryMap = await categoryNameMapOf(db, metas)
  const cards = metas.map((meta) =>
    toListingPostCard(toClientPostFromMeta(meta, [], categoryMap.get(meta.categoryId ?? -1) ?? '')),
  )
  await hydratePostImages(db, cards)
  return cards
}

export async function listFeedPosts(db: Database, metas: readonly PostMetaRow[]): Promise<Post[]> {
  if (metas.length === 0) {
    return []
  }
  const [revisions, tagMap, categoryMap] = await Promise.all([
    hydratePublishedRevisions(db, metas),
    findTagNamesByPostIds(
      db,
      metas.map((meta) => meta.id),
    ),
    categoryNameMapOf(db, metas),
  ])
  const posts = metas.map((meta) => {
    const revision = meta.publishedRevisionId === null ? null : (revisions.get(meta.publishedRevisionId) ?? null)
    return toCmsPost(meta, revision, {
      tags: tagMap.get(meta.id) ?? [],
      categoryName: categoryMap.get(meta.categoryId ?? -1) ?? '',
    })
  })
  await hydratePostImages(db, posts)
  return posts
}
