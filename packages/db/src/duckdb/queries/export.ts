import { desc, sql } from 'drizzle-orm'

import type { AnalyticsReader } from '../connection'
import type { ResolvedAnalyticsQuery } from './types'

import { createAnalyticsQuery, runAnalyticsQuery } from '../query'
import { accessEvents } from '../schema'
import { visitAggregates } from './aggregates'
import { buildAnalyticsFilter } from './query-filter'

export interface AnalyticsExportRow {
  path: string
  views: number
  visitors: number
  referers: number
}

export async function queryExportRows(
  reader: AnalyticsReader,
  input: ResolvedAnalyticsQuery,
): Promise<AnalyticsExportRow[]> {
  const rows = await runAnalyticsQuery(
    reader,
    createAnalyticsQuery({ path: accessEvents.blob1, ...visitAggregates('views') })
      .where(buildAnalyticsFilter(input))
      .groupBy(accessEvents.blob1)
      .orderBy(desc(sql`views`))
      .limit(input.limit ?? 500),
    'export',
  )
  return rows.map((row) => ({
    path: typeof row.path === 'string' ? row.path : '',
    views: Number(row.views ?? 0),
    visitors: Number(row.visitors ?? 0),
    referers: Number(row.referers ?? 0),
  }))
}
