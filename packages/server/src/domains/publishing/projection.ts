import type { AdminMetaBaseDto } from '@kobato/api/contracts/admin/content-admin-base'
import type { AdminPageDto } from '@kobato/api/contracts/admin/pages'
import type { AdminPostDto } from '@kobato/api/contracts/admin/posts'
import type { AdminRevisionDto } from '@kobato/api/contracts/admin/revision'
import type { ClientPost, ListingPostCard, Page, Post } from '@kobato/api/floor/catalog/model'
import type { MarkdownHeading } from '@kobato/api/floor/lexical/headings'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'
import type { Database } from '@kobato/db/sqlite/database'
import type { EntityType } from '@kobato/db/sqlite/target'
import type { ContentRow, PageMetaRow, PostMetaRow } from '@kobato/db/sqlite/types'
import type { MetaRowBase } from '@kobato/server/domains/publishing/meta-fields'

import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { brandingVersionSuffix } from '@kobato/api/floor/settings/presentation'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import {
  findContentById,
  findLatestRevision,
  hydratePublishedRevisions,
} from '@kobato/db/sqlite/operations/content/entity-revision'
import { findCategoryNamesByIds } from '@kobato/db/sqlite/operations/taxonomy/category'
import { findTagNamesByPostIds } from '@kobato/db/sqlite/operations/taxonomy/tag'
import { hydrateImageRefs } from '@kobato/server/domains/media/query'
import { contentMetaDtoFields } from '@kobato/server/domains/publishing/meta-fields'
import { toListingPostCard } from '@kobato/server/floor/catalog/projection'
import z from 'zod'

export async function resolveCategoryName(db: Database, categoryId: number | null): Promise<string> {
  if (categoryId === null) {
    return ''
  }
  const map = await findCategoryNamesByIds(db, [categoryId])
  return map.get(categoryId) ?? ''
}

export function toClientPostFromMeta(
  meta: PostMetaRow,
  tags: string[] = [],
  categoryName = '',
  openGraph?: Parameters<typeof brandingVersionSuffix>[0],
): ClientPost {
  const date = meta.firstPublishedAt ?? meta.publishedAt
  const ogSuffix = brandingVersionSuffix(openGraph)
  return {
    id: String(meta.id),
    title: meta.title,
    date,
    updated: meta.publishedAt,
    comments: meta.commentsEnabled,
    alias: meta.alias,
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
    openGraph?: Parameters<typeof brandingVersionSuffix>[0]
  } = {},
): Post {
  const { bodyHtml, bodyHtmlFeed, bodyState, imageSources, headings } = readRevisionProjection(publishedRevision)

  return {
    ...toClientPostFromMeta(meta, options.tags ?? [], options.categoryName ?? '', options.openGraph),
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
    alias: row.alias,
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

export async function listPostCards(
  db: Database,
  metas: readonly PostMetaRow[],
  openGraph?: Parameters<typeof brandingVersionSuffix>[0],
): Promise<ListingPostCard[]> {
  if (metas.length === 0) {
    return []
  }
  const categoryMap = await categoryNameMapOf(db, metas)
  const cards = metas.map((meta) =>
    toListingPostCard(toClientPostFromMeta(meta, [], categoryMap.get(meta.categoryId ?? -1) ?? '', openGraph)),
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

export function toCmsPage(
  meta: PageMetaRow,
  publishedRevision: ContentRow | null,
  options: {
    coverThumbhash?: string
    coverWidth?: number
    coverHeight?: number
  } = {},
): Page {
  const { bodyHtml, bodyHtmlFeed, bodyState, imageSources, headings } = readRevisionProjection(publishedRevision)

  return {
    id: String(meta.id),
    title: meta.title,
    date: meta.firstPublishedAt ?? meta.publishedAt,
    updated: meta.publishedAt,
    comments: meta.commentsEnabled,
    cover: meta.cover,
    coverThumbhash: options.coverThumbhash,
    coverWidth: options.coverWidth,
    coverHeight: options.coverHeight,
    og: meta.og ?? undefined,
    published: meta.published,
    summary: meta.summary,
    toc: meta.showToc,
    showUpdated: meta.showUpdated,
    contentLanguage: meta.contentLanguage,
    showFriends: meta.showFriends,
    slug: meta.slug,
    permalink: `/${meta.slug}`,
    headings,
    bodyHtml,
    bodyHtmlFeed,
    bodyState,
    imageSources,
    publishedRevisionId: meta.publishedRevisionId,
  }
}

export function toAdminPageDto(
  row: PageMetaRow & { authorName?: string | null },
  options: { commentCount?: number; commentPublicId?: string } = {},
): AdminPageDto {
  return {
    ...toAdminMetaDto(row, options),
    showFriends: row.showFriends,
  }
}

const storedHeadingSchema = z.object({
  depth: z.number(),
  text: verbatimStringSchema,
  // oxlint-disable-next-line zod/prefer-string-schema-with-trim -- stored slugs are preserved verbatim
  slug: z.string().catch(''),
})

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }
  const out: string[] = []
  for (const item of value) {
    const parsed = verbatimStringSchema.safeParse(item)
    if (parsed.success) {
      out.push(parsed.data)
    }
  }
  return out
}

function readLexicalBody(value: unknown): LexicalEditorState {
  return lexicalEditorStateSchema.parse(value)
}

export function readHeadings(value: unknown): MarkdownHeading[] {
  if (!Array.isArray(value)) {
    return []
  }
  const out: MarkdownHeading[] = []
  for (const entry of value) {
    const parsed = storedHeadingSchema.safeParse(entry)
    if (parsed.success) {
      out.push(parsed.data)
    }
  }
  return out
}

export function readRevisionProjection(revision: ContentRow | null): {
  bodyHtml: string | null
  bodyHtmlFeed: string | null
  bodyState: LexicalEditorState | null
  imageSources: string[]
  headings: MarkdownHeading[]
} {
  if (revision === null) {
    return { bodyHtml: null, bodyHtmlFeed: null, bodyState: null, imageSources: [], headings: [] }
  }
  const bodyHtml = revision.bodyHtml
  const bodyHtmlFeed = revision.bodyHtmlFeed
  let bodyState: LexicalEditorState | null = null
  if (bodyHtml === null || bodyHtmlFeed === null) {
    const parsed = lexicalEditorStateSchema.safeParse(revision.body)
    bodyState = parsed.success ? parsed.data : null
  }
  return {
    bodyHtml,
    bodyHtmlFeed,
    bodyState,
    imageSources: readStringArray(revision.imageSources),
    headings: readHeadings(revision.headings),
  }
}

export function toAdminRevisionDto(row: ContentRow): AdminRevisionDto {
  return {
    id: String(row.id),
    revisionNo: row.revisionNo,
    status: row.status === 'published' ? 'published' : 'draft',
    body: readLexicalBody(row.body),
    imageSources: readStringArray(row.imageSources),
    headings: readHeadings(row.headings),
    authorId: row.authorId === null ? null : String(row.authorId),
    clientRevisionToken: row.clientRevisionToken,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function toAdminMetaDto(
  row: MetaRowBase & { authorName?: string | null },
  options: { commentCount?: number; commentPublicId?: string } = {},
): AdminMetaBaseDto {
  return {
    id: String(row.id),
    ...contentMetaDtoFields(row),
    publishedAt: row.publishedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt === null ? null : row.deletedAt.toISOString(),
    publishedRevisionId: row.publishedRevisionId === null ? null : String(row.publishedRevisionId),
    authorId: row.authorId === null ? null : String(row.authorId),
    authorName: row.authorName ?? null,
    commentCount: options.commentCount ?? 0,
    commentPublicId: options.commentPublicId ?? '',
  }
}

export async function loadRevisionPairDtos(
  db: Database,
  entityType: EntityType,
  meta: { id: number; publishedRevisionId: number | null },
): Promise<{ latestRevision: AdminRevisionDto | null; publishedRevision: AdminRevisionDto | null }> {
  const latest = await findLatestRevision(db, entityType, meta.id)
  const published = meta.publishedRevisionId === null ? null : findContentById(db, meta.publishedRevisionId)
  return {
    latestRevision: latest === null ? null : toAdminRevisionDto(latest),
    publishedRevision: published === null ? null : toAdminRevisionDto(published),
  }
}
