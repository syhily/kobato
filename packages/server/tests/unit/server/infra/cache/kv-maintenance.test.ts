import type { SqliteEngine } from '@kobato/db/sqlite/database'

import { drizzle } from 'drizzle-orm/node-sqlite'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fileStoreMock = vi.hoisted(() => ({
  sweepBucket: vi.fn<(bucket: string, now?: number, maxBytes?: number) => Promise<void>>(),
}))

vi.mock('@kobato/server/infra/cache/file-store', () => fileStoreMock)

import { __clearLogCaptureForTests, __logCaptureForTests } from '@kobato/server/infra/logger'

const where = vi.fn().mockResolvedValue(undefined)
const db = Object.assign(drizzle.mock(), { delete: vi.fn(() => ({ where })) })

const { setJobHandleGetter, startAllRegisteredJobs, stopAllScheduledJobs } =
  await import('@kobato/server/infra/job-registry')
const { wireJobRunRecorder } = await import('@kobato/server/infra/db/job-run-recorder')
const { sweepExpiredKvEntries } = await import('@kobato/server/infra/cache/kv-maintenance')
const { CACHE_DECLARATIONS } = await import('@kobato/api/floor/settings/cache-registry')

const SWEEP_INTERVAL_MS = 60 * 60 * 1000

const handleClient = new DatabaseSync(':memory:')
function handleFor(database: SqliteEngine['db']): SqliteEngine {
  return { db: database, client: handleClient, path: ':memory:', inMemory: true, closed: false }
}

let currentDb = db
setJobHandleGetter({ getDatabaseHandle: () => handleFor(currentDb) })
wireJobRunRecorder({ getDb: () => currentDb })

describe('kv-maintenance scheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    __clearLogCaptureForTests()
    fileStoreMock.sweepBucket.mockResolvedValue(undefined)
    currentDb = db
    stopAllScheduledJobs()
  })

  afterEach(() => {
    stopAllScheduledJobs()
  })

  afterAll(() => {
    handleClient.close()
  })

  it('sweeps both auth tables and every cache bucket when the hourly timer fires', async () => {
    startAllRegisteredJobs()
    expect(vi.getTimerCount()).toBe(1)
    expect(db.delete).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(SWEEP_INTERVAL_MS)
    expect(db.delete).toHaveBeenCalledTimes(2)
    expect(fileStoreMock.sweepBucket).toHaveBeenCalledTimes(CACHE_DECLARATIONS.length)
  })

  it('resolves the db lazily at fire time, not at schedule time', async () => {
    startAllRegisteredJobs()

    const freshDb = Object.assign(drizzle.mock(), {
      delete: vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) })),
    })
    currentDb = freshDb

    await vi.advanceTimersByTimeAsync(SWEEP_INTERVAL_MS)
    expect(freshDb.delete).toHaveBeenCalledTimes(2)
    expect(db.delete).not.toHaveBeenCalled()
  })

  it('reschedules the next sweep after each run', async () => {
    startAllRegisteredJobs()
    await vi.advanceTimersByTimeAsync(SWEEP_INTERVAL_MS)
    expect(db.delete).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(SWEEP_INTERVAL_MS)
    expect(db.delete).toHaveBeenCalledTimes(4)
  })

  it('logs the error and still reschedules when the SQL sweep fails', async () => {
    where.mockRejectedValueOnce(new Error('sweep failed'))
    startAllRegisteredJobs()
    await vi.advanceTimersByTimeAsync(SWEEP_INTERVAL_MS)
    expect(__logCaptureForTests().some((e) => e.level === 'error')).toBe(true)
    expect(vi.getTimerCount()).toBe(1)
  })

  it('stops the scheduler', () => {
    startAllRegisteredJobs()
    expect(vi.getTimerCount()).toBe(1)
    stopAllScheduledJobs()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('sweepExpiredKvEntries', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    __clearLogCaptureForTests()
    fileStoreMock.sweepBucket.mockResolvedValue(undefined)
  })

  it('issues one delete per auth table and sweeps every declared bucket', async () => {
    const localWhere = vi.fn().mockResolvedValue(undefined)
    const localDb = Object.assign(drizzle.mock(), { delete: vi.fn(() => ({ where: localWhere })) })
    await sweepExpiredKvEntries(localDb)
    expect(localDb.delete).toHaveBeenCalledTimes(2)
    expect(localWhere).toHaveBeenCalledTimes(2)
    expect(fileStoreMock.sweepBucket.mock.calls.map(([bucket]) => bucket)).toEqual(
      CACHE_DECLARATIONS.map((entry) => entry.id),
    )
  })

  it('bounds only the image variant bucket with a byte cap', async () => {
    const localDb = Object.assign(drizzle.mock(), {
      delete: vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) })),
    })
    await sweepExpiredKvEntries(localDb)
    const capsByBucket = new Map(fileStoreMock.sweepBucket.mock.calls.map(([bucket, , maxBytes]) => [bucket, maxBytes]))
    expect(capsByBucket.get('imageVariant')).toBe(512 * 1024 * 1024)
    for (const declaration of CACHE_DECLARATIONS) {
      if (declaration.id !== 'imageVariant') {
        expect(capsByBucket.has(declaration.id)).toBe(true)
        expect(capsByBucket.get(declaration.id)).toBeUndefined()
      }
    }
  })

  it('isolates one failing bucket and still sweeps the rest', async () => {
    const failing = CACHE_DECLARATIONS[0]!.id
    fileStoreMock.sweepBucket.mockImplementation(async (bucket) => {
      if (bucket === failing) {
        throw new Error('bucket unreadable')
      }
    })
    const localDb = Object.assign(drizzle.mock(), {
      delete: vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) })),
    })

    await expect(sweepExpiredKvEntries(localDb)).resolves.toBeUndefined()
    expect(fileStoreMock.sweepBucket).toHaveBeenCalledTimes(CACHE_DECLARATIONS.length)
    expect(
      __logCaptureForTests().some(
        (entry) => entry.level === 'warn' && (entry.ctx as { bucket?: string } | undefined)?.bucket === failing,
      ),
    ).toBe(true)
  })
})
