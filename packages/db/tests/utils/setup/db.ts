import '@kobato/test/setup/node'
import { afterEach } from 'vitest'

import { setAnalyticsQueryExecutor } from '../../../src/duckdb/query'

afterEach(() => {
  setAnalyticsQueryExecutor(null)
})
