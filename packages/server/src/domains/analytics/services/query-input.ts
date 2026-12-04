import type { ResolvedAnalyticsQuery } from '@kobato/db/duckdb/queries/types'

import { METRIC_TYPES, analyticsQuerySchema } from '@kobato/api/contracts/admin/analytics'
import { resolveAnalyticsRange } from '@kobato/db/duckdb/queries/query-filter'

const SEARCH_KEYS = [
  'preset',
  'startAt',
  'endAt',
  'entityType',
  'entityId',
  'unit',
  'clientTimezone',
  'limit',
  'includeUnknown',
] as const

export type AnalyticsQueryInput = Omit<ResolvedAnalyticsQuery, 'range'>

export function resolveAnalyticsQuery(query: AnalyticsQueryInput): ResolvedAnalyticsQuery {
  return { ...query, range: resolveAnalyticsRange(query) }
}

export function parseAnalyticsSearch(searchParams: URLSearchParams): ResolvedAnalyticsQuery {
  const fields: Record<string, string> = {}
  for (const key of [...SEARCH_KEYS, ...METRIC_TYPES]) {
    const value = searchParams.get(key)
    if (value !== null) {
      fields[key] = value
    }
  }

  let parsed = analyticsQuerySchema.safeParse(fields)
  if (!parsed.success) {
    for (const type of METRIC_TYPES) {
      delete fields[type]
    }
    parsed = analyticsQuerySchema.safeParse(fields)
  }
  const query = parsed.success ? parsed.data : analyticsQuerySchema.parse({})
  return resolveAnalyticsQuery(query)
}
