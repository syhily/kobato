import type { Post } from '@kobato/api/floor/catalog/model'
import type { Database } from '@kobato/db/sqlite/database'

import {
  findEntityMetaById,
  findEntityMetaBySlug,
  findPublicEntityMetaBySlug,
} from '@kobato/db/sqlite/operations/content/entity-meta'
import {
  findLivePostBySlug as findLivePostBySlugOp,
  findLivePostWithRevisionBySlugOrAlias,
} from '@kobato/db/sqlite/operations/content/post'
import { findTagNamesByPostId } from '@kobato/db/sqlite/operations/taxonomy/tag'

import { toCmsPost } from '../projection'
import { hydratePostImages } from '../repos/hydrate'
import { resolveCategoryName } from '../repos/shared'

export function findPostMetaById(db: Database, id: number) {
  return findEntityMetaById(db, 'post', id)
}

export function findPostMetaBySlug(db: Database, slug: string) {
  return findEntityMetaBySlug(db, 'post', slug)
}

export function findPublicPostMetaBySlug(db: Database, slug: string) {
  return findPublicEntityMetaBySlug(db, 'post', slug)
}

export async function findLivePostBySlug(db: Database, slug: string): Promise<{ id: number; title: string } | null> {
  return findLivePostBySlugOp(db, slug)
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
