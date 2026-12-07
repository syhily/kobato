import '@kobato/test/setup/node'
import { setAnalyticsQueryExecutor } from '@kobato/db/duckdb/query'
import { afterEach } from 'vitest'

afterEach(() => {
  setAnalyticsQueryExecutor(null)
})
