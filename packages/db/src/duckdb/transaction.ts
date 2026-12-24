import type { DuckDBConnection } from '@duckdb/node-api'
import type { AnalyticsWriter } from '@kobato/db/duckdb/connection'

import { writerConnection } from '@kobato/db/duckdb/connection'
import { AsyncLocalStorage } from 'node:async_hooks'

const activeTransactions = new AsyncLocalStorage<DuckDBConnection>()
const writerQueues = new WeakMap<DuckDBConnection, Promise<void>>()

function isMissingTransactionError(error: unknown): boolean {
  return error instanceof Error && /no transaction is active/i.test(error.message)
}

async function executeTransaction<T>(connection: DuckDBConnection, run: () => Promise<T>): Promise<T> {
  await connection.run('BEGIN TRANSACTION')
  try {
    const result = await activeTransactions.run(connection, run)
    await connection.run('COMMIT')
    return result
  } catch (error) {
    try {
      await connection.run('ROLLBACK')
    } catch (rollbackError) {
      if (!isMissingTransactionError(rollbackError)) {
        throw new AggregateError([error, rollbackError], 'Analytics transaction rollback failed', {
          cause: rollbackError,
        })
      }
    }
    throw error
  }
}

export function runInAnalyticsWriterTransaction<T>(writer: AnalyticsWriter, run: () => Promise<T>): Promise<T> {
  const connection = writerConnection(writer)
  if (activeTransactions.getStore() === connection) {
    return run()
  }
  const previous = writerQueues.get(connection) ?? Promise.resolve()
  const next = previous.then(() => executeTransaction(connection, run))
  writerQueues.set(
    connection,
    next.then(
      () => undefined,
      () => undefined,
    ),
  )
  return next
}
