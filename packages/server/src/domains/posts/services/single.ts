import type { Post } from '@kobato/api/floor/catalog/model'
import type { Database } from '@kobato/db/sqlite/database'

import {
  findLivePostBySlug as findLivePostBySlugOp,
  findLivePostWithRevisionBySlugOrAlias,
} from '@kobato/db/sqlite/operations/content/post'
import { findCategoryNamesByIds } from '@kobato/db/sqlite/operations/taxonomy/category'
import { findTagNamesByPostId } from '@kobato/db/sqlite/operations/taxonomy/tag'
import { postDescriptor, toCmsPost } from '@kobato/server/domains/posts/descriptor'
import { hydratePostImages } from '@kobato/server/domains/posts/repos/hydrate'

export const findPostMetaById = postDescriptor.repos.findMetaById

export const findPostMetaBySlug = postDescriptor.repos.findMetaBySlug

export const findPublicPostMetaBySlug = postDescriptor.repos.findPublicMetaBySlug

export async function findLivePostBySlug(db: Database, slug: string): Promise<{ id: number; title: string } | null> {
  return findLivePostBySlugOp(db, slug)
}

async function resolveCategoryName(db: Database, categoryId: number | null): Promise<string> {
  if (categoryId === null) {
    return ''
  }
  const map = await findCategoryNamesByIds(db, [categoryId])
  return map.get(categoryId) ?? ''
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
