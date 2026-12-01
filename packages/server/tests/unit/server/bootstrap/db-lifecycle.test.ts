import { databaseOf, sqliteEngineOf } from '@kobato/db/sqlite/database'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const clientMock = { id: 'client' }
const dbMock = { id: 'db' }

let restoreCallback: ((success: boolean, err?: Error) => Promise<void>) | null = null

const initAllBatchers = vi.fn<(...args: unknown[]) => unknown>()
const flushAllBatchers = vi.fn<(...args: unknown[]) => unknown>()
const resetAllBatchers = vi.fn<(...args: unknown[]) => unknown>()
const resetLikeTokenSweep = vi.fn<(...args: unknown[]) => unknown>()
const startLikeTokenSweep = vi.fn<(...args: unknown[]) => unknown>()
const migrateDatabase = vi.fn<(...args: unknown[]) => unknown>()
const refreshBlogSettings = vi.fn<(...args: unknown[]) => unknown>()
const restartServer = vi.fn<(...args: unknown[]) => unknown>()
const setRestartGetDb = vi.fn<(...args: unknown[]) => unknown>()
const setRestartRefreshSettings = vi.fn<(...args: unknown[]) => unknown>()
const closeDatabase = vi.fn<(...args: unknown[]) => unknown>()
const registerShutdownHook = vi.fn((fn: () => unknown) => fn())
const wireRestoreMachine = vi.fn((deps: { complete: (success: boolean, err?: Error) => Promise<void> }) => {
  restoreCallback = deps.complete
})

vi.mock('@kobato/db/sqlite/database', () => ({
  openDatabase: vi.fn(() => ({ db: dbMock, client: clientMock, path: ':memory:', inMemory: true, closed: false })),
  closeDatabase: (handle: { closed: boolean }) => {
    closeDatabase(handle)
    handle.closed = true
  },
  databaseOf: (handle: { db: unknown }) => handle.db,
  sqliteEngineOf: (handle: unknown) => handle,
}))

vi.mock('@kobato/server/infra/db/paths', () => ({
  resolveDatabasePath: () => ':memory:',
  resolveEmbeddedMigrationsRoot: () => null,
}))

vi.mock('@kobato/db/sqlite/migrate', () => ({
  defaultMigrationsFolder: () => '/migrations/sqlite',
  migrateDatabase: (...args: unknown[]) => migrateDatabase(...args),
}))

vi.mock('@kobato/server/infra/config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@kobato/server/infra/config')>()),
  isVitest: () => true,
}))

vi.mock('@kobato/server/infra/lifecycle', () => ({
  registerShutdownHook: (fn: () => unknown) => registerShutdownHook(fn),
  restartServer: (...args: unknown[]) => restartServer(...args),
  setRestartGetDb: (...args: unknown[]) => setRestartGetDb(...args),
  setRestartRefreshSettings: (...args: unknown[]) => setRestartRefreshSettings(...args),
}))

vi.mock('@kobato/server/infra/db/batcher-registry', () => ({
  initAllBatchers: (...args: unknown[]) => initAllBatchers(...args),
  flushAllBatchers: (...args: unknown[]) => flushAllBatchers(...args),
  resetAllBatchers: (...args: unknown[]) => resetAllBatchers(...args),
}))

vi.mock('@kobato/server/domains/analytics/services/batcher', () => ({}))
vi.mock('@kobato/server/domains/analytics/services/pv-batcher', () => ({}))
vi.mock('@kobato/server/domains/audit/services/batcher', () => ({}))

vi.mock('@kobato/server/domains/audit/services/scheduler', () => ({
  rescheduleArchive: vi.fn(),
}))

vi.mock('@kobato/server/domains/backup/scheduler', () => ({
  rescheduleBackup: vi.fn(),
}))

vi.mock('@kobato/server/infra/email/sender', () => ({
  invalidateMailTransportCache: vi.fn(),
}))

vi.mock('@kobato/server/domains/settings/services/section-changes', () => ({
  registerSectionChangeHandler: vi.fn(),
}))

vi.mock('@kobato/server/domains/backup/restore-machine', () => ({
  wireRestoreMachine: (deps: { complete: (success: boolean, err?: Error) => Promise<void> }) =>
    wireRestoreMachine(deps),
}))

vi.mock('@kobato/server/bootstrap/analytics-lifecycle', () => ({
  initAnalyticsDatabase: vi.fn(),
  closeAnalyticsForRestore: vi.fn(),
  snapshotAnalyticsTo: vi.fn(),
}))

vi.mock('@kobato/server/domains/comments/services/likes', () => ({
  resetLikeTokenSweep: (...args: unknown[]) => resetLikeTokenSweep(...args),
  startLikeTokenSweep: (...args: unknown[]) => startLikeTokenSweep(...args),
}))

vi.mock('@kobato/server/domains/settings/services/hydrate', () => ({
  refreshBlogSettings: (...args: unknown[]) => refreshBlogSettings(...args),
}))

const { reopenDatabase, prepareDatabaseForRestore, getDb, getDatabaseHandle } =
  await import('@kobato/server/bootstrap/db-lifecycle')

describe('db-lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('exposes the current db and handle', () => {
    expect(getDb()).toBe(dbMock)
    expect(databaseOf(getDatabaseHandle())).toBe(dbMock)
    expect(sqliteEngineOf(getDatabaseHandle()).client).toBe(clientMock)
  })

  it('prepares the database for the file swap (flush + reset + close, in order)', async () => {
    const handle = getDatabaseHandle()
    await prepareDatabaseForRestore()

    expect(flushAllBatchers).toHaveBeenCalled()
    expect(resetAllBatchers).toHaveBeenCalled()
    expect(resetLikeTokenSweep).toHaveBeenCalled()
    expect(closeDatabase).toHaveBeenCalled()
    expect(handle.closed).toBe(true)

    const order = [flushAllBatchers, resetAllBatchers, resetLikeTokenSweep, closeDatabase].map(
      (mock) => mock.mock.invocationCallOrder[0],
    )
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('reopens a closed handle, reinitializes batchers, and stays idempotent', async () => {
    await reopenDatabase()
    initAllBatchers.mockClear()
    const handle = getDatabaseHandle()
    await prepareDatabaseForRestore()
    expect(handle.closed).toBe(true)

    const instance = await reopenDatabase()
    expect(databaseOf(instance)).toBe(dbMock)
    expect(sqliteEngineOf(instance).client).toBe(clientMock)
    expect(initAllBatchers).toHaveBeenCalled()
    expect(startLikeTokenSweep).toHaveBeenCalledWith(dbMock)

    const again = await reopenDatabase()
    expect(again).toBe(instance)
    expect(initAllBatchers).toHaveBeenCalledTimes(1)
  })

  it('handles successful restore completion', async () => {
    expect(restoreCallback).not.toBeNull()
    await restoreCallback!(true)
    expect(migrateDatabase).toHaveBeenCalled()
    expect(restartServer).toHaveBeenCalled()
  })

  it('handles failed restore completion and pool recreation errors', async () => {
    await restoreCallback!(false, new Error('backup failed'))
    expect(restartServer).toHaveBeenCalled()
  })
})
