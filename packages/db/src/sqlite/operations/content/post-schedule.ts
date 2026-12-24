import type { Database } from '@kobato/db/sqlite/database'

import { liveEntityWhere } from '@kobato/db/sqlite/operations/content/entity-meta'
import { page as pageMetaTable } from '@kobato/db/sqlite/schema/page'
import { post as postMetaTable } from '@kobato/db/sqlite/schema/post'
import { and, asc, count, sql } from 'drizzle-orm'

function nextScheduledFor(
  db: Database,
  table: typeof postMetaTable | typeof pageMetaTable,
  now: Date,
): Date | undefined {
  const rows = db
    .select({ publishedAt: table.publishedAt })
    .from(table)
    .where(and(liveEntityWhere(table, { includeScheduled: true }), sql`${table.publishedAt} > ${now.getTime()}`))
    .orderBy(asc(table.publishedAt))
    .limit(1)
    .all()
  return rows[0]?.publishedAt ?? undefined
}

export function findNextScheduledPublishAt(db: Database): Date | null {
  const now = new Date()
  const times = [nextScheduledFor(db, postMetaTable, now), nextScheduledFor(db, pageMetaTable, now)].filter(
    (at): at is Date => at !== undefined,
  )
  if (times.length === 0) {
    return null
  }
  return new Date(Math.min(...times.map((at) => at.getTime())))
}

export interface LivePostReindexRow {
  id: number
  title: string
  summary: string
  publishedRevisionId: number | null
}

export async function listLivePostReindexBatch(
  db: Database,
  offset: number,
  limit: number,
): Promise<{ rows: LivePostReindexRow[]; total: number }> {
  const liveIncludingScheduled = liveEntityWhere(postMetaTable, { includeScheduled: true })
  const rows = await db
    .select({
      id: postMetaTable.id,
      title: postMetaTable.title,
      summary: postMetaTable.summary,
      publishedRevisionId: postMetaTable.publishedRevisionId,
    })
    .from(postMetaTable)
    .where(liveIncludingScheduled)
    .orderBy(postMetaTable.id)
    .limit(limit)
    .offset(offset)
  const totalRows = await db.select({ count: count() }).from(postMetaTable).where(liveIncludingScheduled)
  return { rows, total: totalRows[0].count }
}
