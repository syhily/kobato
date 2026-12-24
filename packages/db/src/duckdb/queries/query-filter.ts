import type { DateRange } from '@kobato/api/floor/utils/date-range'
import type { AnalyticsRangeInput, ResolvedAnalyticsQuery } from '@kobato/db/duckdb/queries/types'
import type { SQL } from 'drizzle-orm'

import { METRIC_TYPES } from '@kobato/api/contracts/admin/analytics'
import { computeDateRange } from '@kobato/api/floor/utils/date-range'
import { index1Of } from '@kobato/db/duckdb/access-events'
import { METRIC_DIMENSIONS, dimensionWhere } from '@kobato/db/duckdb/queries/metric-dimensions'
import { analyticsIdentifier } from '@kobato/db/duckdb/query'
import { sql } from 'drizzle-orm'

export function buildAnalyticsFilter(query: ResolvedAnalyticsQuery): SQL<boolean> {
  const filters: SQL<boolean>[] = [
    sql<boolean>`${analyticsIdentifier('access_events.is_bot')} = FALSE`,
    sql<boolean>`${analyticsIdentifier('access_events.timestamp')} >= to_timestamp(${query.range.startAt})`,
    sql<boolean>`${analyticsIdentifier('access_events.timestamp')} < to_timestamp(${query.range.endAt})`,
  ]

  if (query.entityType && query.entityId !== undefined) {
    filters.push(
      sql<boolean>`${analyticsIdentifier('access_events.index1')} = ${index1Of(query.entityType, query.entityId)}`,
    )
  }

  if (query.includeUnknown !== true) {
    filters.push(sql<boolean>`${analyticsIdentifier('access_events.blob7')} <> ''`)
  }

  for (const type of METRIC_TYPES) {
    const value = query[type]
    if (typeof value !== 'string' || value === '') {
      continue
    }
    const values = value.split(',').filter(Boolean)
    if (values.length > 0) {
      filters.push(dimensionWhere(METRIC_DIMENSIONS[type], values))
    }
  }

  return sql<boolean>`${sql.join(filters, sql` and `)}`
}

export function resolveAnalyticsRange(query: AnalyticsRangeInput): DateRange {
  if (query.startAt !== undefined && query.endAt !== undefined && query.endAt > query.startAt) {
    return { startAt: query.startAt, endAt: query.endAt }
  }
  return computeDateRange(query.preset ?? 'last-7d')
}

export function isValidTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz }).resolvedOptions()
    return true
  } catch {
    return false
  }
}

export function getSafeTimezone(tz: string): string {
  return isValidTimezone(tz) ? tz : 'Etc/UTC'
}
