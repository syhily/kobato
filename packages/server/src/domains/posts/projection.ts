import type { AdminPostDto } from '@kobato/api/contracts/admin/posts'
import type { ClientPost, ListingPostCard, Post } from '@kobato/api/floor/catalog/model'
import type { Database } from '@kobato/db/sqlite/database'
import type { ContentRow, PostMetaRow } from '@kobato/db/sqlite/types'

import { brandingVersionSuffix } from '@kobato/api/floor/settings/presentation'
import { hydratePublishedRevisions } from '@kobato/db/sqlite/operations/content/entity-revision'
import { findCategoryNamesByIds } from '@kobato/db/sqlite/operations/taxonomy/category'
import { findTagNamesByPostIds } from '@kobato/db/sqlite/operations/taxonomy/tag'
import { readRevisionProjection, toAdminMetaDto } from '@kobato/server/domains/content/projection'
import { hydrateImageRefs } from '@kobato/server/domains/images/services/enhance'
import { toListingPostCard } from '@kobato/server/floor/catalog/projection'
import { getBlogSettingsBundleSync } from '@kobato/server/floor/settings/snapshot'
import { readStringArray } from '@kobato/server/infra/coerce'

export async function resolveCategoryName(db: Database, categoryId: number | null): Promise<string> {
  if (categoryId === null) {
    return ''
  }
  const map = await findCategoryNamesByIds(db, [categoryId])
  return map.get(categoryId) ?? ''
}

export function toClientPostFromMeta(meta: PostMetaRow, tags: string[] = [], categoryName = ''): ClientPost {
  const date = meta.firstPublishedAt ?? meta.publishedAt
  const ogSuffix = brandingVersionSuffix(getBlogSettingsBundleSync()?.assets?.branding?.openGraph)
  return {
    id: String(meta.id),
    title: meta.title,
    date,
    updated: meta.publishedAt,
    comments: meta.commentsEnabled,
    alias: readStringArray(meta.alias),
    tags,
    category: categoryName,
    summary: meta.summary,
    cover: meta.cover || `/images/open-graph.png${ogSuffix}`,
    og: meta.og ?? undefined,
    published: meta.published,
    visible: meta.visible,
    toc: meta.showToc,
    showUpdated: meta.showUpdated,
    contentLanguage: meta.contentLanguage,
    slug: meta.slug,
    permalink: `/posts/${meta.slug}`,
    headings: [],
    pinnedAt: meta.pinnedAt ?? undefined,
  }
}

export function toCmsPost(
  meta: PostMetaRow,
  publishedRevision: ContentRow | null,
  options: {
    coverThumbhash?: string
    coverWidth?: number
    coverHeight?: number
    tags?: string[]
    categoryName?: string
  } = {},
): Post {
  const { bodyHtml, bodyHtmlFeed, bodyState, imageSources, headings } = readRevisionProjection(publishedRevision)

  return {
    ...toClientPostFromMeta(meta, options.tags ?? [], options.categoryName ?? ''),
    coverThumbhash: options.coverThumbhash,
    headings,
    bodyHtml,
    bodyHtmlFeed,
    bodyState,
    imageSources,
    publishedRevisionId: meta.publishedRevisionId,
  }
}

export function toAdminPostDto(
  row: PostMetaRow & { authorName?: string | null },
  options: { commentCount?: number; commentPublicId?: string; tags?: string[]; categoryName?: string } = {},
): AdminPostDto {
  return {
    ...toAdminMetaDto(row, options),
    visible: row.visible,
    category: options.categoryName ?? '',
    categoryId: row.categoryId === null ? null : String(row.categoryId),
    tags: options.tags ?? [],
    alias: readStringArray(row.alias),
    pinnedAt: row.pinnedAt === null ? null : row.pinnedAt.toISOString(),
    firstPublishedAt: row.firstPublishedAt === null ? null : row.firstPublishedAt.toISOString(),
  }
}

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
