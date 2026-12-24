import type { Database } from '@kobato/db/sqlite/database'
import type { EntityType } from '@kobato/db/sqlite/target'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'

import { metaTableFor } from '@kobato/db/sqlite/operations/content/entity-meta'
import { content as contentTable } from '@kobato/db/sqlite/schema/content'
import { friend } from '@kobato/db/sqlite/schema/friend'
import { page } from '@kobato/db/sqlite/schema/page'
import { post } from '@kobato/db/sqlite/schema/post'
import { category } from '@kobato/db/sqlite/schema/taxonomy'
import { count, eq, inArray, ne } from 'drizzle-orm'

export interface EntitySlugTitle {
  type: EntityType
  slug: string
  title: string
}

export async function findEntitySlugTitle(
  db: Database,
  target: { type: 'post' | 'page'; ownerId: number },
): Promise<{ slug: string; title: string } | null> {
  const table = metaTableFor(target.type)
  const rows = await db
    .select({ slug: table.slug, title: table.title })
    .from(table)
    .where(eq(table.id, target.ownerId))
    .limit(1)
  return rows[0] ?? null
}

export async function resolveEntitiesForComments(
  db: Database,
  pairs: ReadonlyArray<{ type: EntityType; ownerId: number }>,
): Promise<Map<string, EntitySlugTitle>> {
  const out = new Map<string, EntitySlugTitle>()
  if (pairs.length === 0) {
    return out
  }
  const idsByType: Record<EntityType, number[]> = { post: [], page: [] }
  const seen = new Set<string>()
  for (const pair of pairs) {
    const key = `${pair.type}:${pair.ownerId}`
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    idsByType[pair.type].push(pair.ownerId)
  }
  for (const type of ['post', 'page'] as const) {
    const ids = idsByType[type]
    if (ids.length === 0) {
      continue
    }
    const table = metaTableFor(type)
    const rows = await db
      .select({ id: table.id, slug: table.slug, title: table.title })
      .from(table)
      .where(inArray(table.id, ids))
    for (const row of rows) {
      out.set(`${type}:${row.id}`, { type, slug: row.slug, title: row.title })
    }
  }
  return out
}

export interface ContentBodyRow {
  id: number
  body: unknown
}

export async function listContentBodies(db: Database): Promise<ContentBodyRow[]> {
  return db.select({ id: contentTable.id, body: contentTable.body }).from(contentTable)
}

export async function updateContentBody(
  db: Database,
  id: number,
  values: { body: unknown; projections?: { bodyHtml: string; bodyText: string; bodyHtmlFeed: string } | null },
): Promise<void> {
  await db
    .update(contentTable)
    .set(
      values.projections === null || values.projections === undefined
        ? { body: values.body }
        : {
            body: values.body,
            bodyHtml: values.projections.bodyHtml,
            bodyText: values.projections.bodyText,
            bodyHtmlFeed: values.projections.bodyHtmlFeed,
          },
    )
    .where(eq(contentTable.id, id))
}

export type CoverOwnerEntity = 'post' | 'page' | 'friend' | 'category'

export interface EntityCoverRow {
  id: number
  url: string
}

function coverColumnFor(entity: CoverOwnerEntity): AnySQLiteColumn {
  if (entity === 'friend') {
    return friend.poster
  }
  if (entity === 'page') {
    return page.cover
  }
  if (entity === 'category') {
    return category.cover
  }
  return post.cover
}

export async function listNonEmptyCoverRows(db: Database, entity: CoverOwnerEntity): Promise<EntityCoverRow[]> {
  const idCol =
    entity === 'friend' ? friend.id : entity === 'page' ? page.id : entity === 'category' ? category.id : post.id
  const coverCol = coverColumnFor(entity)
  return db
    .select({ id: idCol, url: coverCol })
    .from(entity === 'friend' ? friend : entity === 'page' ? page : entity === 'category' ? category : post)
    .where(ne(coverCol, ''))
}

export async function updateEntityCover(
  db: Database,
  entity: CoverOwnerEntity,
  id: number,
  cover: string,
): Promise<void> {
  if (entity === 'friend') {
    await db.update(friend).set({ poster: cover }).where(eq(friend.id, id))
    return
  }
  if (entity === 'page') {
    await db.update(page).set({ cover }).where(eq(page.id, id))
    return
  }
  if (entity === 'category') {
    await db.update(category).set({ cover }).where(eq(category.id, id))
    return
  }
  await db.update(post).set({ cover }).where(eq(post.id, id))
}

export interface ContentProjectionRow {
  id: number
  type: string
  ownerId: number
  revisionNo: number
  body: unknown
  bodyHtml: string | null
  bodyText: string | null
  bodyHtmlFeed: string | null
}

export async function listContentProjectionRows(
  db: Database,
  offset: number,
  limit: number,
): Promise<ContentProjectionRow[]> {
  return db
    .select({
      id: contentTable.id,
      type: contentTable.type,
      ownerId: contentTable.ownerId,
      revisionNo: contentTable.revisionNo,
      body: contentTable.body,
      bodyHtml: contentTable.bodyHtml,
      bodyText: contentTable.bodyText,
      bodyHtmlFeed: contentTable.bodyHtmlFeed,
    })
    .from(contentTable)
    .orderBy(contentTable.id)
    .limit(limit)
    .offset(offset)
}

export async function countContentRows(db: Database): Promise<number> {
  const rows = await db.select({ count: count() }).from(contentTable)
  return rows[0].count
}

export async function updateContentProjections(
  db: Database,
  id: number,
  projections: { bodyHtml: string; bodyText: string; bodyHtmlFeed: string },
): Promise<void> {
  await db.update(contentTable).set(projections).where(eq(contentTable.id, id))
}
