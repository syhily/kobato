import type { ViewsPoint, ViewsDto } from '@kobato/api/contracts/admin/analytics'
import type { TimeUnit } from '@kobato/api/floor/utils/date-range'

import { pickTimeUnit } from '@kobato/api/floor/utils/date-range'
import { sql } from 'drizzle-orm'

import type { AnalyticsReader } from '../connection'
import type { ResolvedAnalyticsQuery } from './types'

import { analyticsIdentifier, createAnalyticsQuery, runAnalyticsQuery } from '../query'
import { visitorsAggregate } from './aggregates'
import { buildAnalyticsFilter, getSafeTimezone } from './query-filter'

const UNIT_FORMAT: Record<TimeUnit, string> = {
  minute: '%Y-%m-%d %H:%M',
  hour: '%Y-%m-%d %H',
  day: '%Y-%m-%d',
}

export async function queryViews(reader: AnalyticsReader, input: ResolvedAnalyticsQuery): Promise<ViewsDto> {
  const unit = input.unit ?? pickTimeUnit(input.range)
  const clientTimezone = getSafeTimezone(input.clientTimezone ?? 'Etc/UTC')

  const rows = await runAnalyticsQuery(
    reader,
    createAnalyticsQuery({
      time: sql<string>`strftime(timezone(${clientTimezone}, ${analyticsIdentifier('access_events.timestamp')}), ${UNIT_FORMAT[unit]})`,
      visits: sql<number>`COUNT(*)`,
      visitors: visitorsAggregate,
    })
      .where(buildAnalyticsFilter(input))
      .groupBy(sql`time`)
      .orderBy(sql`time`),
    'views',
  )
  const points: ViewsPoint[] = rows.map((row) => ({
    time: typeof row.time === 'string' ? row.time : '',
    visits: Number(row.visits),
    visitors: Number(row.visitors),
  }))
  return { unit, clientTimezone, points }
}
