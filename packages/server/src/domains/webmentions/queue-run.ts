import type { Logger } from '@kobato/server/infra/logger'

export interface RunDueRowsOptions<Row> {
  pick: () => Promise<Row[]>
  handleRow: (row: Row) => Promise<void>
  log: Logger
  rowThrewMessage: string
  onRowError?: (row: Row, error: unknown) => Promise<void>
}

export async function runDueRows<Row extends { id: number | string }>(
  options: RunDueRowsOptions<Row>,
): Promise<number> {
  const rows = await options.pick()
  for (const row of rows) {
    try {
      await options.handleRow(row)
    } catch (error: unknown) {
      options.log.warn(options.rowThrewMessage, { id: row.id, error: String(error) })
      await options.onRowError?.(row, error)
    }
  }
  return rows.length
}

export function webmentionBackoffMs(attempts: number): number {
  return Math.min(2 ** attempts * 60_000, 12 * 3_600_000)
}

export function truncateFailureMessage(error: string): string {
  return error.length > 200 ? `${error.slice(0, 200)}…` : error
}
