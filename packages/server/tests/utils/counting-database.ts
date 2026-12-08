import type { Database } from '@kobato/db/sqlite/database'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { sqliteEngineOf } from '@kobato/db/sqlite/database'
import { getTestDatabaseHandle } from '@kobato/server/tests/utils/integration-db'
import { drizzle } from 'drizzle-orm/node-sqlite'

export function countingDatabaseOf(): { db: Database; queries: string[] } {
  const queries: string[] = []
  const counting = drizzle({
    client: sqliteEngineOf(getTestDatabaseHandle()).client,
    logger: { logQuery: (query) => queries.push(query) },
  })
  return { db: unsafeCast<Database>(counting), queries }
}
