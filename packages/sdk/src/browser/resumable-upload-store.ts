import type { StoredUploadRecord, UploadScope } from '@kobato/sdk/browser/resumable-upload-model'

import { locationOrigin, validateStoredRecord } from '@kobato/sdk/browser/resumable-upload-model'

export interface ResumableUploadStore {
  readonly durable: boolean
  read(fingerprint: string): StoredUploadRecord | null
  write(fingerprint: string, record: StoredUploadRecord): void
  remove(fingerprint: string): void
  listByKey(scope: UploadScope, key: string): StoredUploadRecord[]
}

export interface RecordRemovalUploadStore extends ResumableUploadStore {
  removeRecord(record: StoredUploadRecord): void
}

const RECORD_KEY_PREFIX = 'kobato-upload:v1:record:'
const INDEX_KEY_PREFIX = 'kobato-upload:v1:index:'
const PROBE_KEY = 'kobato-upload:v1:probe'

function recordStorageKey(fingerprint: string): string {
  return RECORD_KEY_PREFIX + encodeURIComponent(fingerprint)
}

function indexStorageKey(scope: UploadScope, key: string): string {
  return `${INDEX_KEY_PREFIX}${encodeURIComponent(scope)}:${encodeURIComponent(key)}`
}

function parseRecord(raw: string | null): StoredUploadRecord | null {
  if (raw === null) {
    return null
  }
  try {
    return validateStoredRecord(JSON.parse(raw), locationOrigin())
  } catch {
    return null
  }
}

function recordIndexEntries(raw: string | null): string[] {
  if (raw === null) {
    return []
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed.filter((entry): entry is string => typeof entry === 'string')
  } catch {
    return []
  }
}

function sameTicketRecord(candidate: StoredUploadRecord | null, record: StoredUploadRecord): boolean {
  return candidate !== null && candidate.ticket.id === record.ticket.id
}

export function createMemoryUploadStore(): RecordRemovalUploadStore {
  const records = new Map<string, StoredUploadRecord>()
  const index = new Map<string, Set<string>>()

  function addToIndex(storageKey: string, record: StoredUploadRecord): void {
    const indexKey = indexStorageKey(record.scope, record.key)
    const entries = index.get(indexKey) ?? new Set<string>()
    entries.add(storageKey)
    index.set(indexKey, entries)
  }

  function removeFromIndex(storageKey: string): void {
    for (const [indexKey, entries] of index) {
      if (entries.delete(storageKey) && entries.size === 0) {
        index.delete(indexKey)
      }
    }
  }

  return {
    durable: false,
    read(fingerprint) {
      const record = records.get(recordStorageKey(fingerprint))
      return record === undefined ? null : validateStoredRecord(record, locationOrigin())
    },
    write(fingerprint, record) {
      const storageKey = recordStorageKey(fingerprint)
      records.set(storageKey, record)
      addToIndex(storageKey, record)
    },
    remove(fingerprint) {
      const storageKey = recordStorageKey(fingerprint)
      if (records.delete(storageKey)) {
        removeFromIndex(storageKey)
      }
    },
    listByKey(scope, key) {
      const entries = index.get(indexStorageKey(scope, key)) ?? new Set<string>()
      const found: StoredUploadRecord[] = []
      for (const storageKey of entries) {
        const valid = validateStoredRecord(records.get(storageKey), locationOrigin())
        if (valid?.scope === scope && valid.key === key) {
          found.push(valid)
        }
      }
      return found
    },
    removeRecord(record) {
      const indexKey = indexStorageKey(record.scope, record.key)
      const entries = index.get(indexKey) ?? new Set<string>()
      for (const storageKey of entries) {
        if (sameTicketRecord(records.get(storageKey) ?? null, record)) {
          records.delete(storageKey)
          removeFromIndex(storageKey)
          return
        }
      }
    },
  }
}

function createLocalStorageUploadStore(): RecordRemovalUploadStore {
  const storage = window.localStorage
  let memory: RecordRemovalUploadStore | null = null

  return {
    get durable() {
      return memory === null
    },
    read(fingerprint) {
      if (memory !== null) {
        return memory.read(fingerprint)
      }
      const storageKey = recordStorageKey(fingerprint)
      let raw: string | null
      try {
        raw = storage.getItem(storageKey)
      } catch {
        memory = createMemoryUploadStore()
        return memory.read(fingerprint)
      }
      const record = parseRecord(raw)
      if (record === null && raw !== null) {
        try {
          storage.removeItem(storageKey)
        } catch {
          memory = createMemoryUploadStore()
          return memory.read(fingerprint)
        }
      }
      return record
    },
    write(fingerprint, record) {
      if (memory !== null) {
        memory.write(fingerprint, record)
        return
      }
      try {
        const storageKey = recordStorageKey(fingerprint)
        storage.setItem(storageKey, JSON.stringify(record))
        const indexKey = indexStorageKey(record.scope, record.key)
        const entries = recordIndexEntries(storage.getItem(indexKey))
        storage.setItem(indexKey, JSON.stringify(entries.includes(storageKey) ? entries : [...entries, storageKey]))
      } catch {
        memory = createMemoryUploadStore()
        memory.write(fingerprint, record)
      }
    },
    remove(fingerprint) {
      if (memory !== null) {
        memory.remove(fingerprint)
        return
      }
      try {
        const storageKey = recordStorageKey(fingerprint)
        const record = parseRecord(storage.getItem(storageKey))
        storage.removeItem(storageKey)
        if (record !== null) {
          const indexKey = indexStorageKey(record.scope, record.key)
          const entries = recordIndexEntries(storage.getItem(indexKey))
          storage.setItem(indexKey, JSON.stringify(entries.filter((entry) => entry !== storageKey)))
        }
      } catch {
        memory = createMemoryUploadStore()
        memory.remove(fingerprint)
      }
    },
    listByKey(scope, key) {
      if (memory !== null) {
        return memory.listByKey(scope, key)
      }
      let entries: string[]
      try {
        entries = recordIndexEntries(storage.getItem(indexStorageKey(scope, key)))
      } catch {
        memory = createMemoryUploadStore()
        return memory.listByKey(scope, key)
      }
      const found: StoredUploadRecord[] = []
      const kept: string[] = []
      for (const storageKey of entries) {
        let record: StoredUploadRecord | null
        try {
          record = parseRecord(storage.getItem(storageKey))
        } catch {
          memory = createMemoryUploadStore()
          return memory.listByKey(scope, key)
        }
        if (record === null) {
          continue
        }
        kept.push(storageKey)
        if (record.scope === scope && record.key === key) {
          found.push(record)
        }
      }
      if (kept.length !== entries.length) {
        try {
          storage.setItem(indexStorageKey(scope, key), JSON.stringify(kept))
        } catch {
          memory = createMemoryUploadStore()
        }
      }
      return found
    },
    removeRecord(record) {
      if (memory !== null) {
        memory.removeRecord(record)
        return
      }
      let entries: string[]
      try {
        entries = recordIndexEntries(storage.getItem(indexStorageKey(record.scope, record.key)))
      } catch {
        memory = createMemoryUploadStore()
        memory.removeRecord(record)
        return
      }
      for (const storageKey of entries) {
        let candidate: StoredUploadRecord | null
        try {
          candidate = parseRecord(storage.getItem(storageKey))
        } catch {
          memory = createMemoryUploadStore()
          memory.removeRecord(record)
          return
        }
        if (sameTicketRecord(candidate, record)) {
          try {
            storage.removeItem(storageKey)
            const indexKey = indexStorageKey(record.scope, record.key)
            const indexed = recordIndexEntries(storage.getItem(indexKey))
            storage.setItem(indexKey, JSON.stringify(indexed.filter((entry) => entry !== storageKey)))
          } catch {
            memory = createMemoryUploadStore()
            memory.removeRecord(record)
          }
          return
        }
      }
    },
  }
}

export function createBrowserUploadStore(): RecordRemovalUploadStore {
  if (typeof window === 'undefined') {
    return createMemoryUploadStore()
  }
  try {
    window.localStorage.setItem(PROBE_KEY, '1')
    window.localStorage.removeItem(PROBE_KEY)
  } catch {
    return createMemoryUploadStore()
  }
  return createLocalStorageUploadStore()
}
