import type { DatabaseHandle } from '@kobato/db/sqlite/database'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { createRestoreCompletion } from '@kobato/server/domains/backup/restore-completion'
import { setEnginePathsOverride } from '@kobato/server/infra/db/paths'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let enginePaths: { database: string; analytics: string }

beforeEach(() => {
  const dir = mkdtempSync(join(tmpdir(), 'kobato-restore-completion-'))
  enginePaths = { database: join(dir, 'kobato.db'), analytics: join(dir, 'analytics.duckdb') }
  setEnginePathsOverride(enginePaths)
})

afterEach(() => {
  setEnginePathsOverride(null)
  rmSync(join(enginePaths.database, '..'), { recursive: true, force: true })
})

function makeDeps() {
  const dbRun = vi.fn()
  return {
    reopenDatabase: vi.fn(async () => testFixture<DatabaseHandle>({ db: {}, client: { exec: vi.fn() } })),
    getDb: vi.fn(() =>
      testFixture<Parameters<Parameters<typeof createRestoreCompletion>[0]['migrateDatabase']>[0]>({ run: dbRun }),
    ),
    migrateDatabase: vi.fn(async () => undefined),
    wipeCache: vi.fn(async () => undefined),
    notifyCacheWipeFailed: vi.fn<() => void>(),
    restartServer: vi.fn(async () => undefined),
    rollbackPreRestoreFiles: vi.fn(async () => undefined),
    cleanupPreRestoreFiles: vi.fn(async () => undefined),
    dbRun,
  }
}

describe('backup/restore-completion', () => {
  it('runs migrations, ANALYZE, and the restart after a successful restore', async () => {
    const deps = makeDeps()

    await createRestoreCompletion(deps)(true, undefined)

    expect(deps.migrateDatabase).toHaveBeenCalledTimes(1)
    expect(deps.dbRun).toHaveBeenCalledTimes(1)
    expect(deps.restartServer).toHaveBeenCalledTimes(1)
    expect(deps.wipeCache).toHaveBeenCalledTimes(1)
    expect(deps.notifyCacheWipeFailed).not.toHaveBeenCalled()
  })

  it('wipes the cache after reopen/migrate and before restart', async () => {
    const deps = makeDeps()

    await createRestoreCompletion(deps)(true, undefined)

    const reopenAt = deps.reopenDatabase.mock.invocationCallOrder[0]
    const migrateAt = deps.migrateDatabase.mock.invocationCallOrder[0]
    const wipeAt = deps.wipeCache.mock.invocationCallOrder[0]
    const restartAt = deps.restartServer.mock.invocationCallOrder[0]
    expect(reopenAt).toBeLessThan(migrateAt)
    expect(migrateAt).toBeLessThan(wipeAt)
    expect(wipeAt).toBeLessThan(restartAt)
  })

  it('notifies admins and still restarts when the cache wipe fails', async () => {
    const deps = makeDeps()
    deps.wipeCache.mockRejectedValue(new AggregateError([new Error('bucket busy')], 'cache wipe failed'))

    await createRestoreCompletion(deps)(true, undefined)

    expect(deps.wipeCache).toHaveBeenCalledTimes(1)
    expect(deps.notifyCacheWipeFailed).toHaveBeenCalledTimes(1)
    expect(deps.restartServer).toHaveBeenCalledTimes(1)
  })

  it('still restarts when the cache-wipe notification itself throws', async () => {
    const deps = makeDeps()
    deps.wipeCache.mockRejectedValue(new Error('cache wipe failed'))
    deps.notifyCacheWipeFailed.mockImplementation(() => {
      throw new Error('notifications unavailable')
    })

    await expect(createRestoreCompletion(deps)(true, undefined)).resolves.toBeUndefined()
    expect(deps.notifyCacheWipeFailed).toHaveBeenCalledTimes(1)
    expect(deps.restartServer).toHaveBeenCalledTimes(1)
  })

  it('rolls the pre-restore originals back before restarting on failure', async () => {
    const deps = makeDeps()

    await createRestoreCompletion(deps)(false, new Error('restore failed'))

    expect(deps.rollbackPreRestoreFiles).toHaveBeenCalledTimes(1)
    expect(deps.rollbackPreRestoreFiles.mock.invocationCallOrder[0]).toBeLessThan(
      deps.restartServer.mock.invocationCallOrder[0],
    )
    expect(deps.cleanupPreRestoreFiles).not.toHaveBeenCalled()
    expect(deps.wipeCache).not.toHaveBeenCalled()
    expect(deps.notifyCacheWipeFailed).not.toHaveBeenCalled()
  })

  it('cleans the pre-restore originals after a successful restore and never rolls back', async () => {
    const deps = makeDeps()

    await createRestoreCompletion(deps)(true, undefined)

    expect(deps.restartServer).toHaveBeenCalledTimes(1)
    expect(deps.cleanupPreRestoreFiles).toHaveBeenCalledTimes(1)
    expect(deps.rollbackPreRestoreFiles).not.toHaveBeenCalled()
  })

  it('logs error but still restarts server when migrations fail', async () => {
    const deps = makeDeps()
    deps.migrateDatabase.mockRejectedValue(new Error('migration failed'))

    await createRestoreCompletion(deps)(true, undefined)

    expect(deps.restartServer).toHaveBeenCalledTimes(1)
    expect(deps.wipeCache).toHaveBeenCalledTimes(1)
  })

  it('never restarts into a dead handle when the reopen fails', async () => {
    const deps = makeDeps()
    deps.reopenDatabase.mockRejectedValue(new Error('reopen failed'))

    await createRestoreCompletion(deps)(true, undefined)

    expect(deps.migrateDatabase).not.toHaveBeenCalled()
    expect(deps.restartServer).not.toHaveBeenCalled()
    expect(deps.cleanupPreRestoreFiles).not.toHaveBeenCalled()
    expect(deps.wipeCache).not.toHaveBeenCalled()
    expect(deps.notifyCacheWipeFailed).not.toHaveBeenCalled()
  })
})
