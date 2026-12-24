import type { Database } from '@kobato/db/sqlite/database'

import { getTestDatabaseHandle } from '@kobato/server/tests/utils/integration-db'
import { drizzle } from 'drizzle-orm/node-sqlite'

export function countingDatabaseOf(): { db: Database; queries: string[] } {
  const queries: string[] = []
  const counting = drizzle({
    client: getTestDatabaseHandle().client,
    logger: { logQuery: (query) => queries.push(query) },
  })
  return { db: counting, queries }
}
