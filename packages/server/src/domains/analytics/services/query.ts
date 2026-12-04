import type { MetricType } from '@kobato/api/contracts/admin/analytics'
import type { AnalyticsReader } from '@kobato/db/duckdb/connection'
import type { CountersSummary, HeatmapCell, MetricRow, ViewsSeries } from '@kobato/db/duckdb/queries/types'
import type { AnalyticsQueryInput } from '@kobato/server/domains/analytics/services/query-input'

import { queryCounters } from '@kobato/db/duckdb/queries/counters'
import { queryHeatmap } from '@kobato/db/duckdb/queries/heatmap'
import { queryMetric } from '@kobato/db/duckdb/queries/metric'
import { queryViews } from '@kobato/db/duckdb/queries/views'
import { resolveAnalyticsQuery } from '@kobato/server/domains/analytics/services/query-input'

export function analyticsCounters(reader: AnalyticsReader, input: AnalyticsQueryInput): Promise<CountersSummary> {
  return queryCounters(reader, resolveAnalyticsQuery(input))
}

export function analyticsViews(reader: AnalyticsReader, input: AnalyticsQueryInput): Promise<ViewsSeries> {
  return queryViews(reader, resolveAnalyticsQuery(input))
}

export function analyticsHeatmap(reader: AnalyticsReader, input: AnalyticsQueryInput): Promise<HeatmapCell[]> {
  return queryHeatmap(reader, resolveAnalyticsQuery(input))
}

export function analyticsMetric(
  reader: AnalyticsReader,
  input: AnalyticsQueryInput,
  type: MetricType,
  limit?: number,
): Promise<MetricRow[]> {
  return queryMetric(reader, resolveAnalyticsQuery(input), type, limit)
}
