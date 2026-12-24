import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const migrateMock = vi.fn()

vi.mock('drizzle-orm/node-sqlite/migrator', () => ({
  migrate: migrateMock,
}))

const { defaultMigrationsFolder, MIGRATIONS_TABLE, migrateDatabase } = await import('../../../src/sqlite/migrate')

describe('db migrations', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses the package-owned migration folder by default', () => {
    const db = unsafeCast<Parameters<typeof migrateDatabase>[0]>({})
    migrateDatabase(db)

    expect(migrateMock).toHaveBeenCalledWith(db, {
      migrationsFolder: defaultMigrationsFolder(),
      migrationsTable: MIGRATIONS_TABLE,
    })
  })

  it('resolves the SQLite leaf below an embedded migrations root', () => {
    expect(defaultMigrationsFolder('/vfs/drizzle')).toBe('/vfs/drizzle/sqlite')
  })

  it('owns the migration lifecycle around a caller-provided adapter', () => {
    const logger = { info: vi.fn(), error: vi.fn() }
    const db = unsafeCast<Parameters<typeof migrateDatabase>[0]>({})
    migrateDatabase(db, { migrationsFolder: '/vfs/drizzle', embedded: true, logger })

    expect(migrateMock).toHaveBeenCalledWith(db, {
      migrationsFolder: '/vfs/drizzle',
      migrationsTable: MIGRATIONS_TABLE,
    })
    expect(logger.info).toHaveBeenNthCalledWith(1, 'Running database migrations', {
      migrationsFolder: '/vfs/drizzle',
      embedded: true,
    })
    expect(logger.info).toHaveBeenNthCalledWith(2, 'Database migrations completed')
    expect(logger.error).not.toHaveBeenCalled()
  })

  it('logs and propagates migration failures', () => {
    const logger = { info: vi.fn(), error: vi.fn() }
    migrateMock.mockImplementationOnce(() => {
      throw new Error('boom')
    })

    expect(() => migrateDatabase(unsafeCast<Parameters<typeof migrateDatabase>[0]>({}), { logger })).toThrow('boom')
    expect(logger.error).toHaveBeenCalledWith('Database migrations failed', { error: 'boom' })
  })
})
