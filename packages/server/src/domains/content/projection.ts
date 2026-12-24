import type { AdminMetaBaseDto } from '@kobato/api/contracts/admin/content-admin-base'
import type { AdminRevisionDto } from '@kobato/api/contracts/admin/revision'
import type { MarkdownHeading } from '@kobato/api/floor/lexical/headings'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'
import type { Database } from '@kobato/db/sqlite/database'
import type { EntityType } from '@kobato/db/sqlite/target'
import type { ContentRow } from '@kobato/db/sqlite/types'
import type { MetaRowBase } from '@kobato/server/domains/content/meta-fields'

import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { findContentById, findLatestRevision } from '@kobato/db/sqlite/operations/content/entity-revision'
import { contentMetaDtoFields } from '@kobato/server/domains/content/meta-fields'
import { readStringArray } from '@kobato/server/infra/coerce'

function readLexicalBody(value: unknown): LexicalEditorState {
  return lexicalEditorStateSchema.parse(value)
}

export function readHeadings(value: unknown): MarkdownHeading[] {
  if (!Array.isArray(value)) {
    return []
  }
  const out: MarkdownHeading[] = []
  for (const entry of value) {
    if (!isRecord(entry)) {
      continue
    }
    if (typeof entry.depth !== 'number' || typeof entry.text !== 'string') {
      continue
    }
    out.push({
      depth: entry.depth,
      text: entry.text,
      slug: typeof entry.slug === 'string' ? entry.slug : '',
    })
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
