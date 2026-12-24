import type { ClientPost } from '@kobato/api/floor/catalog/model'
import type { Database } from '@kobato/db/sqlite/database'
import type { PostMetaRow } from '@kobato/db/sqlite/types'

import { brandingVersionSuffix } from '@kobato/api/floor/settings/presentation'
import { findCategoryNamesByIds } from '@kobato/db/sqlite/operations/taxonomy/category'

import { getBlogSettingsBundleSync } from '../../../floor/settings/snapshot'
import { readStringArray } from '../../../infra/coerce'

export type PostMetaWithAuthor = PostMetaRow & { authorName: string | null }

function defaultOpenGraphSuffix(): string {
  return brandingVersionSuffix(getBlogSettingsBundleSync()?.assets?.branding?.openGraph)
}

export function toClientPostFromMeta(meta: PostMetaRow, tags: string[] = [], categoryName = ''): ClientPost {
  const date = meta.firstPublishedAt ?? meta.publishedAt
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
    cover: meta.cover || `/images/open-graph.png${defaultOpenGraphSuffix()}`,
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

export async function resolveCategoryName(db: Database, categoryId: number | null): Promise<string> {
  if (categoryId === null) {
    return ''
  }
  const map = await findCategoryNamesByIds(db, [categoryId])
  return map.get(categoryId) ?? ''
}
