import type { AnalyticsOverviewData, MetricRow, MetricType } from '@kobato/api/contracts/admin/analytics'
import type { AnalyticsReader } from '@kobato/db/duckdb/connection'
import type { ResolvedAnalyticsQuery } from '@kobato/db/duckdb/queries/types'

import {
  analyticsQuerySchema,
  METRIC_GROUP_TABS,
  METRIC_GROUPS,
  METRIC_TYPES,
} from '@kobato/api/contracts/admin/analytics'
import { queryCounters } from '@kobato/db/duckdb/queries/counters'
import { queryExportRows } from '@kobato/db/duckdb/queries/export'
import { queryMetric } from '@kobato/db/duckdb/queries/metric'
import { resolveAnalyticsRange } from '@kobato/db/duckdb/queries/query-filter'

const ANALYTICS_QUERY_KEYS = Object.keys(analyticsQuerySchema.shape)

export type AnalyticsQueryInput = Omit<ResolvedAnalyticsQuery, 'range'>

export function resolveAnalyticsQuery(query: AnalyticsQueryInput): ResolvedAnalyticsQuery {
  return { ...query, range: resolveAnalyticsRange(query) }
}

export function parseAnalyticsSearch(searchParams: URLSearchParams): ResolvedAnalyticsQuery {
  const fields: Record<string, string> = {}
  for (const key of ANALYTICS_QUERY_KEYS) {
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

const CSV_COLUMNS = ['path', 'views', 'visitors', 'referers'] as const

const FORMULA_PREFIX = /^[\t\r ]*[=+\-@]/

export function csvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? '' : String(value)
  if (FORMULA_PREFIX.test(text)) {
    text = `'${text}`
  }
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export async function queryExportCsv(reader: AnalyticsReader, input: ResolvedAnalyticsQuery): Promise<string> {
  const rows = await queryExportRows(reader, input)
  const lines = [CSV_COLUMNS.join(',')]
  for (const row of rows) {
    lines.push(CSV_COLUMNS.map((column) => csvCell(row[column])).join(','))
  }
  return `${lines.join('\r\n')}\r\n`
}
