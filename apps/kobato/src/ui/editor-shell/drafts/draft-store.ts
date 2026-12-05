import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

const DB_NAME = 'kobato-drafts'
const DB_VERSION = 1
const STORE_NAME = 'drafts'

export const DRAFT_STORAGE_VERSION = 2

export type DraftType = 'post-edit' | 'page-edit' | 'post-create' | 'page-create'

export interface DraftRecord<TBody = unknown, TMeta = unknown> {
  key: string
  type: DraftType
  body: TBody
  meta?: TMeta
  savedAt: number
  version: number
}

interface DraftsDB extends DBSchema {
  drafts: {
    key: string
    value: DraftRecord
    indexes: {
      byType: DraftType
      bySavedAt: number
    }
  }
}

let dbPromise: Promise<IDBPDatabase<DraftsDB>> | null = null

export function __resetDbForTests(): void {
  dbPromise = null
}

export async function __clearAllDraftsForTests(): Promise<void> {
  const db = await openDB<DraftsDB>(DB_NAME, DB_VERSION, { upgrade: upgradeDraftsDb })
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    await tx.store.clear()
    await tx.done
  } finally {
    db.close()
  }
}

function inferTypeFromKey(key: string): DraftType | null {
  if (key.startsWith('cms-post-draft:new:')) {
    return 'post-create'
  }
  if (key.startsWith('cms-page-draft:new:')) {
    return 'page-create'
  }
  if (key.startsWith('cms-post-draft:')) {
    return 'post-edit'
  }
  if (key.startsWith('cms-page-draft:')) {
    return 'page-edit'
  }
  return null
}

async function migrateFromLocalStorage(db: IDBPDatabase<DraftsDB>): Promise<void> {
  if (typeof window === 'undefined') {
    return
  }

  const keysToMigrate: string[] = []
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i)
    if (key === null) {
      continue
    }
    if (key.startsWith('cms-post-draft:') || key.startsWith('cms-page-draft:')) {
      keysToMigrate.push(key)
    }
  }

  if (keysToMigrate.length === 0) {
    return
  }

  const tx = db.transaction(STORE_NAME, 'readwrite')
  const store = tx.store

  for (const key of keysToMigrate) {
    const raw = window.localStorage.getItem(key)
    if (raw === null) {
      continue
    }

    try {
      const parsed: unknown = JSON.parse(raw)
      if (!isRecord(parsed)) {
        continue
      }
      const record = parsed
      if (record.version !== DRAFT_STORAGE_VERSION) {
        continue
      }
      if (!isRecord(record.body) || !isRecord(record.body.root)) {
        continue
      }

      const type = inferTypeFromKey(key)
      if (type === null) {
        continue
      }

      void store.put({
        key,
        type,
        body: record.body,
        meta: record.meta,
        savedAt: typeof record.savedAt === 'number' ? record.savedAt : Date.now(),
        version: DRAFT_STORAGE_VERSION,
      })

      window.localStorage.removeItem(key)
    } catch {}
  }

  await tx.done
}

function upgradeDraftsDb(db: IDBPDatabase<DraftsDB>, oldVersion: number): void {
  if (oldVersion < 1) {
    const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' })
    store.createIndex('byType', 'type')
    store.createIndex('bySavedAt', 'savedAt')
  }
}

function getDb(): Promise<IDBPDatabase<DraftsDB>> {
  if (dbPromise === null) {
    dbPromise = openDB<DraftsDB>(DB_NAME, DB_VERSION, {
      upgrade: upgradeDraftsDb,
    })
      .then(async (db) => {
        await migrateFromLocalStorage(db)
        return db
      })
      .catch((err) => {
        dbPromise = null
        throw err
      })
  }
  return dbPromise
}

export async function getDraft(key: string): Promise<DraftRecord | null> {
  try {
    const db = await getDb()
    const record = await db.get(STORE_NAME, key)
    return record ?? null
  } catch {
    return null
  }
}

export async function setDraft(key: string, record: DraftRecord): Promise<void> {
  try {
    const db = await getDb()
    await db.put(STORE_NAME, record)
  } catch {}
}

export async function removeDraft(key: string): Promise<void> {
  try {
    const db = await getDb()
    await db.delete(STORE_NAME, key)
  } catch {}
}

export async function removeDraftsByPrefix(prefix: string): Promise<void> {
  try {
    const db = await getDb()
    const keys = await db.getAllKeys(STORE_NAME, IDBKeyRange.bound(prefix, `${prefix}\uffff`))
    if (keys.length === 0) {
      return
    }
    const tx = db.transaction(STORE_NAME, 'readwrite')
    for (const key of keys) {
      void tx.store.delete(key)
    }
    await tx.done
  } catch {}
}
