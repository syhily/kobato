import type { Database } from '@kobato/db/sqlite/database'
import type { EntityType } from '@kobato/db/sqlite/target'
import type { NewPageMeta, NewPostMeta, PageMetaRow, PostMetaRow } from '@kobato/db/sqlite/types'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { page as pageMetaTable } from '@kobato/db/sqlite/schema/page'
import { post as postMetaTable } from '@kobato/db/sqlite/schema/post'
import { postTag } from '@kobato/db/sqlite/schema/post-tag'
import { tag as tagTable } from '@kobato/db/sqlite/schema/taxonomy'
import { type SQL, and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm'

export type AnyMetaRow = PostMetaRow | PageMetaRow

interface EntityMetaTypes {
  post: { row: PostMetaRow; insert: NewPostMeta; patch: Partial<NewPostMeta> }
  page: { row: PageMetaRow; insert: NewPageMeta; patch: Partial<NewPageMeta> }
}

export type EntityMetaRow<T extends EntityType> = EntityMetaTypes[T]['row']
type EntityMetaInsert<T extends EntityType> = EntityMetaTypes[T]['insert']
type EntityMetaPatch<T extends EntityType> = EntityMetaTypes[T]['patch']

export class SlugOccupiedError extends Error {
  constructor(
    readonly slug: string,
    readonly occupantType: EntityType,
  ) {
    super(`slug '${slug}' is taken by a ${occupantType}`)
    this.name = 'SlugOccupiedError'
  }
}

export interface LiveGateOptions {
  asOf?: Date
  includeScheduled?: boolean
}

export function liveEntityWhere(
  table: typeof postMetaTable | typeof pageMetaTable,
  options: LiveGateOptions = {},
): SQL {
  const conditions: SQL[] = [isNull(table.deletedAt), eq(table.published, true), isNotNull(table.publishedRevisionId)]
  if (!options.includeScheduled) {
    const asOf = options.asOf ?? new Date()
    conditions.push(sql`${table.publishedAt} <= ${asOf.getTime()}`)
  }
  return and(...conditions)!
}

export function promotedEntityWhere(table: typeof postMetaTable | typeof pageMetaTable): SQL {
  return and(eq(table.published, true), isNotNull(table.publishedRevisionId))!
}

export function metaTableFor(entityType: EntityType) {
  return entityType === 'page' ? pageMetaTable : postMetaTable
}

function selectMetaRow<T extends EntityType>(
  db: Database,
  entityType: T,
  where: SQL | undefined,
): EntityMetaRow<T> | null {
  const table = metaTableFor(entityType)
  const rows = db.select().from(table).where(where).limit(1).all()
  return rows[0] === undefined ? null : unsafeCast<EntityMetaRow<T>>(rows[0])
}

export function findEntityMetaById<T extends EntityType>(
  db: Database,
  entityType: T,
  id: number,
): EntityMetaRow<T> | null {
  return selectMetaRow(db, entityType, eq(metaTableFor(entityType).id, id))
}

export function findEntityMetaBySlug<T extends EntityType>(
  db: Database,
  entityType: T,
  slug: string,
): EntityMetaRow<T> | null {
  return selectMetaRow(db, entityType, eq(metaTableFor(entityType).slug, slug))
}

export function findPublicEntityMetaBySlug<T extends EntityType>(
  db: Database,
  entityType: T,
  slug: string,
): EntityMetaRow<T> | null {
  const table = metaTableFor(entityType)
  return selectMetaRow(db, entityType, and(eq(table.slug, slug), isNull(table.deletedAt)))
}

export function insertEntityMeta<T extends EntityType>(
  db: Database,
  entityType: T,
  values: EntityMetaInsert<T>,
): EntityMetaRow<T> {
  const rows =
    entityType === 'post'
      ? db.insert(postMetaTable).values(values).returning().all()
      : db.insert(pageMetaTable).values(values).returning().all()
  return unsafeCast<EntityMetaRow<T>>(rows[0])
}

export function updateEntityMetaById<T extends EntityType>(
  db: Database,
  entityType: T,
  id: number,
  patch: EntityMetaPatch<T>,
): EntityMetaRow<T> | null {
  const table = metaTableFor(entityType)
  const rows = db
    .update(table)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(table.id, id))
    .returning()
    .all()
  return rows[0] === undefined ? null : unsafeCast<EntityMetaRow<T>>(rows[0])
}

export interface EntitySitemapRow {
  slug: string
  firstPublishedAt: Date | null
  publishedAt: Date
}

export async function findLiveEntityBySlug(
  db: Database,
  entityType: EntityType,
  slug: string,
): Promise<{ id: number; title: string } | null> {
  const table = metaTableFor(entityType)
  const rows = await db
    .select({ id: table.id, title: table.title })
    .from(table)
    .where(and(eq(table.slug, slug), liveEntityWhere(table)))
    .limit(1)
  return rows[0] ?? null
}

export async function listSitemapEntityRows(
  db: Database,
  entityType: EntityType,
  now = new Date(),
): Promise<EntitySitemapRow[]> {
  const table = metaTableFor(entityType)
  return db
    .select({
      slug: table.slug,
      firstPublishedAt: table.firstPublishedAt,
      publishedAt: table.publishedAt,
    })
    .from(table)
    .where(liveEntityWhere(table, { asOf: now }))
    .orderBy(desc(table.firstPublishedAt))
}

export function postTagNameCondition(tagName: string): SQL {
  return sql`EXISTS (
    SELECT 1 FROM ${postTag}
    INNER JOIN ${tagTable} ON ${eq(postTag.tagId, tagTable.id)}
    WHERE ${eq(postTag.postId, postMetaTable.id)} AND ${eq(tagTable.name, tagName)}
  )`
}
