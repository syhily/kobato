import type { HeatmapCell } from '@kobato/api/contracts/admin/analytics'

import { sql } from 'drizzle-orm'

import type { AnalyticsReader } from '../connection'
import type { ResolvedAnalyticsQuery } from './types'

import { analyticsIdentifier, createAnalyticsQuery, runAnalyticsQuery } from '../query'
import { visitorsAggregate } from './aggregates'
import { buildAnalyticsFilter, getSafeTimezone } from './query-filter'

export async function queryHeatmap(reader: AnalyticsReader, input: ResolvedAnalyticsQuery): Promise<HeatmapCell[]> {
  const clientTimezone = getSafeTimezone(input.clientTimezone ?? 'Etc/UTC')
  const tzTimestamp = sql`timezone(${clientTimezone}, ${analyticsIdentifier('access_events.timestamp')})`

  const rows = await runAnalyticsQuery(
    reader,
    createAnalyticsQuery({
      weekday: sql<number>`isodow(${tzTimestamp})`,
      hour: sql<number>`hour(${tzTimestamp})`,
      visits: sql<number>`COUNT(*)`,
      visitors: visitorsAggregate,
    })
      .where(buildAnalyticsFilter(input))
      .groupBy(sql`weekday`, sql`hour`)
      .orderBy(sql`weekday`, sql`hour`),
    'heatmap',
  )
  return rows.map((row) => ({
    weekday: Number(row.weekday),
    hour: Number(row.hour),
    visits: Number(row.visits),
    visitors: Number(row.visitors),
  }))
}
