import type { AnalyticsOverviewData, MetricType } from '@kobato/api/contracts/admin/analytics'
import type { AnalyticsReader } from '@kobato/db/duckdb/connection'
import type { AnalyticsExportRow } from '@kobato/db/duckdb/queries/export'
import type {
  CountersSummary,
  HeatmapCell,
  MetricRow,
  ResolvedAnalyticsQuery,
  ViewsSeries,
} from '@kobato/db/duckdb/queries/types'

import { METRIC_GROUPS, METRIC_GROUP_TABS } from '@kobato/api/contracts/admin/analytics'
import { queryCounters } from '@kobato/db/duckdb/queries/counters'
import { queryExportRows } from '@kobato/db/duckdb/queries/export'
import { queryHeatmap } from '@kobato/db/duckdb/queries/heatmap'
import { queryMetric } from '@kobato/db/duckdb/queries/metric'
import { queryViews } from '@kobato/db/duckdb/queries/views'

export function analyticsCounters(reader: AnalyticsReader, input: ResolvedAnalyticsQuery): Promise<CountersSummary> {
  return queryCounters(reader, input)
}

export function analyticsViews(reader: AnalyticsReader, input: ResolvedAnalyticsQuery): Promise<ViewsSeries> {
  return queryViews(reader, input)
}

export function analyticsHeatmap(reader: AnalyticsReader, input: ResolvedAnalyticsQuery): Promise<HeatmapCell[]> {
  return queryHeatmap(reader, input)
}

export function analyticsMetric(
  reader: AnalyticsReader,
  input: ResolvedAnalyticsQuery,
  type: MetricType,
  limit?: number,
): Promise<MetricRow[]> {
  return queryMetric(reader, input, type, limit)
}

export function analyticsExportRows(
  reader: AnalyticsReader,
  input: ResolvedAnalyticsQuery,
): Promise<AnalyticsExportRow[]> {
  return queryExportRows(reader, input)
}

export async function loadAnalyticsOverview(
  reader: AnalyticsReader,
  input: ResolvedAnalyticsQuery,
): Promise<AnalyticsOverviewData> {
  const initialMetricTypes = METRIC_GROUPS.map((g) => METRIC_GROUP_TABS[g][0]!)

  const [counters, ...metricRows] = await Promise.all([
    queryCounters(reader, input),
    ...initialMetricTypes.map((t) => queryMetric(reader, input, t, 10)),
  ])

  const initialMetrics: Partial<Record<MetricType, MetricRow[]>> = {}
  initialMetricTypes.forEach((t, idx) => {
    initialMetrics[t] = metricRows[idx]!
  })

  return { counters, initialMetrics }
}
