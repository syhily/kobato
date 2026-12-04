import type { AnalyticsReader } from '@kobato/db/duckdb/connection'
import type { AnalyticsQueryInput } from '@kobato/server/domains/analytics/services/query-input'

import { queryExportRows } from '@kobato/db/duckdb/queries/export'
import { resolveAnalyticsQuery } from '@kobato/server/domains/analytics/services/query-input'

const CSV_COLUMNS = ['path', 'views', 'visitors', 'referers'] as const

const FORMULA_PREFIX = /^[\t\r ]*[=+\-@]/

export function csvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? '' : String(value)
  if (FORMULA_PREFIX.test(text)) {
    text = `'${text}`
  }
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export async function queryExportCsv(reader: AnalyticsReader, input: AnalyticsQueryInput): Promise<string> {
  const rows = await queryExportRows(reader, resolveAnalyticsQuery(input))
  const lines = [CSV_COLUMNS.join(',')]
  for (const row of rows) {
    lines.push(CSV_COLUMNS.map((column) => csvCell(row[column])).join(','))
  }
  return `${lines.join('\r\n')}\r\n`
}
