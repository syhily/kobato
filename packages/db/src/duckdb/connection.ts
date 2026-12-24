import type { DuckDBConnection, DuckDBInstance } from '@duckdb/node-api'
import type { Query, SQLWrapper } from 'drizzle-orm'

export type AnalyticsHandle = DuckDbEngine

export interface DuckDbEngine {
  instance: DuckDBInstance
  writer: DuckDBConnection
  reader: DuckDBConnection
  path: string
  inMemory: boolean
  closed: boolean
}

export type AnalyticsWriter = DuckDBConnection
export type AnalyticsReader = DuckDBConnection

export interface AnalyticsCompilable extends SQLWrapper {
  toSQL(): Query
}

export type AnalyticsQuery = AnalyticsCompilable
