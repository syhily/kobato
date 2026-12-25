import type { DbExecutor } from '@kobato/db/sqlite/database'
import type { EntityType } from '@kobato/db/sqlite/target'
import type { NewPageMeta, NewPostMeta, PageMetaRow, PostMetaRow } from '@kobato/db/sqlite/types'

import { page as pageMetaTable } from '@kobato/db/sqlite/schema/page'
import { post as postMetaTable } from '@kobato/db/sqlite/schema/post'
import { type SQL, and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm'

export type AnyMetaRow = PostMetaRow | PageMetaRow

interface EntityMetaTypes {
  post: { row: PostMetaRow; insert: NewPostMeta; patch: Partial<NewPostMeta> }
  page: { row: PageMetaRow; insert: NewPageMeta; patch: Partial<NewPageMeta> }
}

export type EntityMetaRow<T extends EntityType> = EntityMetaTypes[T]['row']
export type EntityMetaPatch<T extends EntityType> = EntityMetaTypes[T]['patch']
export type EntityMetaInsert<T extends EntityType> = EntityMetaTypes[T]['insert']

export class SlugOccupiedError extends Error {
  constructor(
    readonly slug: string,
    readonly occupantType: EntityType,
  ) {
    super(`slug '${slug}' is taken by a ${occupantType}`)
    this.name = 'SlugOccupiedError'
  }
}

interface LiveGateOptions {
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

export function findEntityMetaById<T extends EntityType>(
  db: DbExecutor,
  entityType: T,
  id: number,
): EntityMetaRow<T> | null {
  const rows =
    entityType === 'page'
      ? db.select().from(pageMetaTable).where(eq(pageMetaTable.id, id)).limit(1).all()
      : db.select().from(postMetaTable).where(eq(postMetaTable.id, id)).limit(1).all()
  return rows[0] ?? null
}

export function findPublicEntityMetaBySlug<T extends EntityType>(
  db: DbExecutor,
  entityType: T,
  slug: string,
): EntityMetaRow<T> | null {
  const rows =
    entityType === 'page'
      ? db
          .select()
          .from(pageMetaTable)
          .where(and(eq(pageMetaTable.slug, slug), isNull(pageMetaTable.deletedAt)))
          .limit(1)
          .all()
      : db
          .select()
          .from(postMetaTable)
          .where(and(eq(postMetaTable.slug, slug), isNull(postMetaTable.deletedAt)))
          .limit(1)
          .all()
  return rows[0] ?? null
}

export function updateEntityMetaById<T extends EntityType>(
  db: DbExecutor,
  entityType: T,
  id: number,
  patch: EntityMetaPatch<T>,
): EntityMetaRow<T> | null {
  const rows =
    entityType === 'page'
      ? db
          .update(pageMetaTable)
          .set({ ...patch, updatedAt: new Date() })
          .where(eq(pageMetaTable.id, id))
          .returning()
          .all()
      : db
          .update(postMetaTable)
          .set({ ...patch, updatedAt: new Date() })
          .where(eq(postMetaTable.id, id))
          .returning()
          .all()
  return rows[0] ?? null
}

interface EntitySitemapRow {
  slug: string
  firstPublishedAt: Date | null
  publishedAt: Date
}

export async function findLiveEntityBySlug(
  db: DbExecutor,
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
  db: DbExecutor,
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

type InsertEntityMetaInput = { entityType: 'post'; values: NewPostMeta } | { entityType: 'page'; values: NewPageMeta }

export function insertEntityMetaRow(db: DbExecutor, input: InsertEntityMetaInput & { entityType: 'post' }): PostMetaRow
export function insertEntityMetaRow(db: DbExecutor, input: InsertEntityMetaInput & { entityType: 'page' }): PageMetaRow
export function insertEntityMetaRow(db: DbExecutor, input: InsertEntityMetaInput): PostMetaRow | PageMetaRow {
  return input.entityType === 'post'
    ? db.insert(postMetaTable).values(input.values).returning().all()[0]
    : db.insert(pageMetaTable).values(input.values).returning().all()[0]
}

type UpdateEntityMetaInput =
  | { entityType: 'post'; id: number; patch: Partial<NewPostMeta> }
  | { entityType: 'page'; id: number; patch: Partial<NewPageMeta> }

export function updateEntityMetaRow(
  db: DbExecutor,
  input: UpdateEntityMetaInput & { entityType: 'post' },
): PostMetaRow | null
export function updateEntityMetaRow(
  db: DbExecutor,
  input: UpdateEntityMetaInput & { entityType: 'page' },
): PageMetaRow | null
export function updateEntityMetaRow(db: DbExecutor, input: UpdateEntityMetaInput): PostMetaRow | PageMetaRow | null {
  if (input.entityType === 'post') {
    const rows = db
      .update(postMetaTable)
      .set({ ...input.patch, updatedAt: new Date() })
      .where(eq(postMetaTable.id, input.id))
      .returning()
      .all()
    return rows[0] ?? null
  }
  const rows = db
    .update(pageMetaTable)
    .set({ ...input.patch, updatedAt: new Date() })
    .where(eq(pageMetaTable.id, input.id))
    .returning()
    .all()
  return rows[0] ?? null
}

export function softDeleteEntityMetaRow(db: DbExecutor, entityType: EntityType, id: number): boolean {
  const table = metaTableFor(entityType)
  const deleted = db
    .update(table)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(table.id, id), isNull(table.deletedAt)))
    .returning({ id: table.id })
    .all()
  return deleted.length > 0
}

export function restoreEntityMetaRow(db: DbExecutor, entityType: EntityType, id: number): AnyMetaRow | null {
  const table = metaTableFor(entityType)
  const rows = db
    .update(table)
    .set({ deletedAt: null, updatedAt: new Date() })
    .where(eq(table.id, id))
    .returning({ id: table.id })
    .all()
  if (rows.length === 0) {
    return null
  }
  return findEntityMetaById(db, entityType, id)
}
