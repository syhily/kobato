import { and, desc, eq } from 'drizzle-orm'

import type { Database } from '../../database'

import { sqliteOf } from '../../database'
import { page as pageMetaTable } from '../../schema/page'
import { liveEntityWhere } from './entity-meta'

export async function findLivePageBySlug(db: Database, slug: string): Promise<{ id: number; title: string } | null> {
  const rows = await sqliteOf(db)
    .select({ id: pageMetaTable.id, title: pageMetaTable.title })
    .from(pageMetaTable)
    .where(and(eq(pageMetaTable.slug, slug), liveEntityWhere(pageMetaTable)))
    .limit(1)
  return rows[0] ?? null
}

export interface SitemapPageRow {
  slug: string
  firstPublishedAt: Date | null
  publishedAt: Date
}

export async function listSitemapPages(db: Database, now = new Date()): Promise<SitemapPageRow[]> {
  return sqliteOf(db)
    .select({
      slug: pageMetaTable.slug,
      firstPublishedAt: pageMetaTable.firstPublishedAt,
      publishedAt: pageMetaTable.publishedAt,
    })
    .from(pageMetaTable)
    .where(liveEntityWhere(pageMetaTable, { asOf: now }))
    .orderBy(desc(pageMetaTable.firstPublishedAt))
}
