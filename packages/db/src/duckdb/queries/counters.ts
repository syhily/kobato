import type { CountersDto } from '@kobato/api/contracts/admin/analytics'

import type { AnalyticsReader } from '../connection'
import type { ResolvedAnalyticsQuery } from './types'

import { createAnalyticsQuery, runAnalyticsQuery } from '../query'
import { visitAggregates } from './aggregates'
import { buildAnalyticsFilter } from './query-filter'

export async function queryCounters(reader: AnalyticsReader, input: ResolvedAnalyticsQuery): Promise<CountersDto> {
  const rows = await runAnalyticsQuery(
    reader,
    createAnalyticsQuery(visitAggregates('visits')).where(buildAnalyticsFilter(input)),
    'counters',
  )
  const row = rows[0]
  return {
    visits: Number(row?.visits ?? 0),
    visitors: Number(row?.visitors ?? 0),
    referers: Number(row?.referers ?? 0),
  }
}
