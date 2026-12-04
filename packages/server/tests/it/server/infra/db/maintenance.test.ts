import type { DatabaseHandle } from '@kobato/db/sqlite/database'

import { databaseOf, sqliteEngineOf, sqliteOf } from '@kobato/db/sqlite/database'
import { jobRun } from '@kobato/db/sqlite/schema/job-run'
import { runDbMaintenance } from '@kobato/server/infra/db/maintenance'
import { __clearLogCaptureForTests, __logCaptureForTests } from '@kobato/server/infra/logger'
import { getTestDatabaseHandle } from '@kobato/server/tests/utils/integration-db'
import { beforeEach, describe, expect, it, vi } from 'vitest'

function pragmaNumber(handle: DatabaseHandle, pragma: string): number {
  const row = sqliteEngineOf(handle).client.prepare(`PRAGMA ${pragma}`).get()
  const value = row === undefined ? undefined : Object.values(row)[0]
  return typeof value === 'number' ? value : Number(value ?? 0)
}

const handle = getTestDatabaseHandle()

beforeEach(() => {
  vi.clearAllMocks()
  __clearLogCaptureForTests()
  sqliteEngineOf(handle).client.exec('DROP TABLE IF EXISTS maintenance_probe')
})

describe('db maintenance — SQLite freelist drain (plan §1.11)', () => {
  it('drains the freelist and logs page stats before and after', () => {
    sqliteEngineOf(handle).client.exec('CREATE TABLE maintenance_probe (id INTEGER PRIMARY KEY, payload TEXT)')
    const payload = 'x'.repeat(4096)
    const insert = sqliteEngineOf(handle).client.prepare('INSERT INTO maintenance_probe (payload) VALUES (?)')
    for (let i = 0; i < 256; i++) {
      insert.run(payload)
    }
    sqliteEngineOf(handle).client.exec('DELETE FROM maintenance_probe')
    const freelistBefore = pragmaNumber(handle, 'freelist_count')
    expect(freelistBefore).toBeGreaterThan(0)

    runDbMaintenance(handle)

    expect(pragmaNumber(handle, 'freelist_count')).toBeLessThan(freelistBefore)
    const entry = __logCaptureForTests().find((entry) => entry.msg === 'database maintenance completed')
    expect(entry).toBeDefined()
    expect(entry!.level).toBe('info')
    expect(typeof entry!.ctx.pagesBefore).toBe('number')
    expect(typeof entry!.ctx.pagesAfter).toBe('number')
    expect(entry!.ctx.freelistBefore).toBe(freelistBefore)
    expect(typeof entry!.ctx.freelistAfter).toBe('number')
  })
})

describe('db maintenance — job_run history prune', () => {
  it('prunes job_run rows past the retention window and logs the count', () => {
    const db = databaseOf(handle)
    sqliteOf(db).delete(jobRun).run()
    const old = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000)
    sqliteOf(db)
      .insert(jobRun)
      .values({ taskKey: 'backup', trigger: 'scheduled', status: 'success', startedAt: old })
      .run()
    sqliteOf(db)
      .insert(jobRun)
      .values({ taskKey: 'backup', trigger: 'scheduled', status: 'success', startedAt: new Date() })
      .run()

    runDbMaintenance(handle)

    expect(sqliteOf(db).select().from(jobRun).all()).toHaveLength(1)
    const entry = __logCaptureForTests().find((entry) => entry.msg === 'database maintenance completed')
    expect(entry).toBeDefined()
    expect(entry!.level).toBe('info')
    expect(entry!.ctx).toMatchObject({ jobRunsPruned: 1 })
  })
})
