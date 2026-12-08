import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { seedSetting } from '@kobato/pack/instance/seed'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'

function settingDatabase(): DatabaseSync {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE "setting" (
    "id" integer PRIMARY KEY AUTOINCREMENT,
    "scope" text NOT NULL UNIQUE,
    "data" text NOT NULL,
    "updated_at" integer NOT NULL,
    "updated_by" integer
  )`)
  return db
}

interface SettingRow {
  scope: string
  data: string
  updated_at: number
  updated_by: number | null
}

function readRows(db: DatabaseSync): SettingRow[] {
  return unsafeCast<SettingRow[]>(
    db.prepare(`SELECT "scope", "data", "updated_at", "updated_by" FROM "setting" ORDER BY "scope"`).all(),
  )
}

describe('instance/seed — seedSetting', () => {
  it('writes the registry scope with the four setting columns and updated_by left unset', () => {
    const db = settingDatabase()

    seedSetting(db, 'webmentions', { webmention: { receiveEnabled: false, displayOnPosts: true } })

    const rows = readRows(db)
    expect(rows).toHaveLength(1)
    expect(Object.keys(rows[0]!).sort()).toEqual(['data', 'scope', 'updated_at', 'updated_by'])
    expect(rows[0]!.scope).toBe('blog.webmentions')
    expect(rows[0]!.data).toBe(JSON.stringify({ webmention: { receiveEnabled: false, displayOnPosts: true } }))
    expect(rows[0]!.updated_by).toBeNull()
  })

  it('overwrites an existing scope by default and keeps it with keepExisting', () => {
    const db = settingDatabase()
    const first = { webmention: { receiveEnabled: true, displayOnPosts: true } }
    const second = { webmention: { receiveEnabled: false, displayOnPosts: false } }

    seedSetting(db, 'webmentions', first)
    const seeded = readRows(db)
    expect(seeded).toHaveLength(1)
    expect(JSON.parse(seeded[0]!.data)).toEqual(first)

    seedSetting(db, 'webmentions', second)
    const overwritten = readRows(db)
    expect(overwritten).toHaveLength(1)
    expect(JSON.parse(overwritten[0]!.data)).toEqual(second)
    expect(overwritten[0]!.updated_at).toBeGreaterThanOrEqual(seeded[0]!.updated_at)

    const fresh = settingDatabase()
    seedSetting(fresh, 'webmentions', first)
    seedSetting(fresh, 'webmentions', second, { keepExisting: true })
    const kept = readRows(fresh)
    expect(kept).toHaveLength(1)
    expect(JSON.parse(kept[0]!.data)).toEqual(first)
  })

  it('throws when the payload does not match the section schema', () => {
    const db = settingDatabase()

    expect(() => seedSetting(db, 'webmentions', { nonsense: true })).toThrow(/does not match the section schema/)
    expect(readRows(db)).toEqual([])
  })

  it('stores the schema output, so section defaults like the general titleSeparator are applied', () => {
    const db = settingDatabase()

    seedSetting(db, 'general', {
      title: 'Kobato Smoke',
      description: 'Release smoke test instance',
      website: 'http://127.0.0.1',
      keywords: [],
      author: { name: 'Smoke Admin', email: 'admin@kobato.test', url: 'http://127.0.0.1' },
      locale: 'zh-CN',
      timeZone: 'Asia/Shanghai',
      initialYear: 2026,
    })

    const stored: unknown = JSON.parse(readRows(db)[0]!.data)
    expect(stored).toMatchObject({ titleSeparator: '-', locale: 'zh-CN', title: 'Kobato Smoke' })
  })
})
