import type { Database, DatabaseHandle } from '@kobato/db/sqlite/database'

import { closeDatabase, openDatabase } from '@kobato/db/sqlite/database'
import { migrateDatabase } from '@kobato/db/sqlite/migrate'
import { adoptDatabaseHandle, getDatabaseHandle } from '@kobato/server/bootstrap/db-lifecycle'
import { flushPendingCacheWrites, wipeCacheForRestore } from '@kobato/server/infra/cache/registry'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll } from 'vitest'

const openHandles: DatabaseHandle[] = []
const tempDirs: string[] = []
let emptyTemplate: Uint8Array | null = null

let isolatedHandle = createMigratedMemoryHandle()
adoptDatabaseHandle(isolatedHandle)

function createMigratedMemoryHandle(): DatabaseHandle {
  const handle = openDatabase(':memory:')
  migrateDatabase(handle.db)
  return handle
}

function ensureIsolatedHandleOpen(): DatabaseHandle {
  if (isolatedHandle.closed) {
    isolatedHandle = createMigratedMemoryHandle()
    emptyTemplate = new Uint8Array(isolatedHandle.client.serialize())
    adoptDatabaseHandle(isolatedHandle)
  } else if (getDatabaseHandle() !== isolatedHandle) {
    adoptDatabaseHandle(isolatedHandle)
  }
  return isolatedHandle
}

export function ensureTestDatabase(): Promise<void> {
  ensureIsolatedHandleOpen()
  return Promise.resolve()
}

export function getTestDb(): Database {
  return ensureIsolatedHandleOpen().db
}

export function getTestDatabaseHandle(): DatabaseHandle {
  return ensureIsolatedHandleOpen()
}

export function createTestDatabaseFile(): DatabaseHandle {
  const dir = mkdtempSync(join(tmpdir(), 'kobato-it-extra-'))
  tempDirs.push(dir)
  const handle = openDatabase(join(dir, 'test.db'))
  migrateDatabase(handle.db)
  openHandles.push(handle)
  return handle
}

export function closeAllTestDatabases(): void {
  for (const handle of openHandles.splice(0)) {
    try {
      closeDatabase(handle)
    } catch {}
  }
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
}

afterAll(() => {
  closeAllTestDatabases()
})

export async function clearAllTables(_db: Database): Promise<void> {
  const handle = ensureIsolatedHandleOpen()
  if (emptyTemplate === null) {
    emptyTemplate = new Uint8Array(handle.client.serialize())
  }
  handle.client.deserialize(new Uint8Array(emptyTemplate))
  handle.client.exec('PRAGMA foreign_keys = ON;')
  await flushPendingCacheWrites()
  await wipeCacheForRestore()
}
