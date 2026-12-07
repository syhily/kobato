import type { EnrichedAccessEvent } from '@kobato/db/duckdb/access-events'
import type { AnalyticsHandle, DuckDbEngine } from '@kobato/db/duckdb/connection'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { engineOf } from '@kobato/db/duckdb/connection'
import { closeAnalyticsDatabase, openAnalyticsDatabase } from '@kobato/db/duckdb/database'
import {
  __adoptAnalyticsHandleForTests,
  __resetAnalyticsEngineForTests,
  closeAnalyticsForRestore,
  initAnalyticsDatabase,
  runAnalyticsMaintenance,
  snapshotAnalyticsTo,
} from '@kobato/server/bootstrap/analytics-lifecycle'
import { flushAccessLog, pushAccessEvent } from '@kobato/server/domains/analytics/services/batcher'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { stopAllScheduledJobs } from '@kobato/server/infra/job-registry'
import { closeTestAnalyticsDb, createTestAnalyticsDb } from '@kobato/server/tests/utils/analytics-db'
import { getTestDatabaseHandle, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

let analyticsHandle: AnalyticsHandle
let stagingDir: string

function makeEvent(overrides: Partial<EnrichedAccessEvent> = {}): EnrichedAccessEvent {
  return {
    eventId: randomUUID(),
    ts: new Date('2024-01-01T00:00:00Z'),
    visitorHash: 'v',
    path: '/',
    entityType: 'post',
    entityId: 1,
    referer: '',
    refererHost: '',
    country: '',
    region: '',
    city: '',
    latitude: null,
    longitude: null,
    timezone: '',
    language: '',
    ua: '',
    browser: '',
    browserType: '',
    os: '',
    device: '',
    deviceType: '',
    isBot: false,
    ...overrides,
  }
}

async function accessLogPaths(handle: AnalyticsHandle): Promise<unknown[]> {
  const rows = await engineOf(handle).reader.runAndReadAll('SELECT blob1 AS path FROM access_events ORDER BY blob1')
  const objects = rows.getRowObjects()
  return objects.map((row) => row.path)
}

beforeEach(async () => {
  await resetAllBatchers()
  if (analyticsHandle?.closed === false) {
    await closeTestAnalyticsDb(analyticsHandle)
  }
  analyticsHandle = await createTestAnalyticsDb()
  __resetAnalyticsEngineForTests()
  __adoptAnalyticsHandleForTests(analyticsHandle)
  initAllBatchers(getTestDatabaseHandle())
  stagingDir = mkdtempSync(join(tmpdir(), 'kobato-snapshot-'))
})

afterAll(async () => {
  await resetAllBatchers()
  __resetAnalyticsEngineForTests()
  if (analyticsHandle?.closed === false) {
    await closeTestAnalyticsDb(analyticsHandle)
  }
  rmSync(stagingDir, { recursive: true, force: true })
})

describe('snapshotAnalyticsTo', () => {
  it('archives a consistent copy: the staged file opens and carries every pre-snapshot row', async () => {
    pushAccessEvent({ event: makeEvent({ path: '/a' }), envServer: null })
    pushAccessEvent({ event: makeEvent({ path: '/b' }), envServer: null })
    await flushAccessLog()

    const stagingPath = join(stagingDir, 'analytics.duckdb')
    expect(await snapshotAnalyticsTo(stagingPath)).toBe(true)

    const copy = await openAnalyticsDatabase(stagingPath)
    try {
      expect(await accessLogPaths(copy)).toEqual(['/a', '/b'])
    } finally {
      await closeAnalyticsDatabase(copy)
    }
  })

  it('loses no appends across the window: an event pushed during CHECKPOINT lands after resume', async () => {
    const realWriter = engineOf(analyticsHandle).writer
    const decorated = unsafeCast<DuckDbEngine['writer']>(Object.create(realWriter))
    decorated.run = async (sql: string) => {
      if (sql === 'CHECKPOINT') {
        pushAccessEvent({ event: makeEvent({ path: '/during' }), envServer: null })
      }
      return realWriter.run(sql)
    }
    __resetAnalyticsEngineForTests()
    __adoptAnalyticsHandleForTests(unsafeCast<AnalyticsHandle>({ ...analyticsHandle, writer: decorated }))

    pushAccessEvent({ event: makeEvent({ path: '/before' }), envServer: null })
    expect(await snapshotAnalyticsTo(join(stagingDir, 'analytics.duckdb'))).toBe(true)

    await flushAccessLog()
    expect(await accessLogPaths(analyticsHandle)).toEqual(['/before', '/during'])
  })

  it('resumes the batcher even when the copy fails', async () => {
    const stagingPath = join(stagingDir, 'missing-dir', 'analytics.duckdb')
    await expect(snapshotAnalyticsTo(stagingPath)).rejects.toThrow()

    pushAccessEvent({ event: makeEvent({ path: '/after-failure' }), envServer: null })
    const result = await flushAccessLog()
    expect(result).toEqual({ committed: 1, deadLettered: 0 })
    expect(await accessLogPaths(analyticsHandle)).toEqual(['/after-failure'])
  })

  it('holds the retention DELETE out of a concurrent snapshot window (mutation lock)', async () => {
    pushAccessEvent({
      event: makeEvent({ path: '/old', ts: new Date(Date.now() - 200 * 24 * 60 * 60 * 1000) }),
      envServer: null,
    })
    pushAccessEvent({ event: makeEvent({ path: '/new', ts: new Date() }), envServer: null })
    await flushAccessLog()

    const realWriter = engineOf(analyticsHandle).writer
    const decorated = unsafeCast<DuckDbEngine['writer']>(Object.create(realWriter))
    let checkpointEntered!: () => void
    const entered = new Promise<void>((resolve) => {
      checkpointEntered = resolve
    })
    let releaseCheckpoint!: () => void
    const gate = new Promise<void>((resolve) => {
      releaseCheckpoint = resolve
    })
    decorated.run = async (sql: string) => {
      if (sql === 'CHECKPOINT') {
        checkpointEntered()
        await gate
      }
      return realWriter.run(sql)
    }
    decorated.runAndReadAll = (sql: string, params?: never) => realWriter.runAndReadAll(sql, params)
    const realReader = engineOf(analyticsHandle).reader
    const decoratedReader = unsafeCast<DuckDbEngine['reader']>(Object.create(realReader))
    const maintenanceStatements: string[] = []
    decoratedReader.runAndReadAll = (sql: string, params?: never) => {
      maintenanceStatements.push(sql)
      return realReader.runAndReadAll(sql, params)
    }
    __resetAnalyticsEngineForTests()
    __adoptAnalyticsHandleForTests(
      unsafeCast<AnalyticsHandle>({ ...analyticsHandle, writer: decorated, reader: decoratedReader }),
    )

    const snapshot = snapshotAnalyticsTo(join(stagingDir, 'analytics.duckdb'))
    await entered

    let maintenanceDone = false
    const maintenance = runAnalyticsMaintenance().then(() => {
      maintenanceDone = true
    })
    await new Promise((resolve) => setImmediate(resolve))
    expect(maintenanceDone).toBe(false)
    expect(maintenanceStatements).toEqual([])
    expect(await accessLogPaths(analyticsHandle)).toContain('/old')

    releaseCheckpoint()
    await snapshot
    await maintenance
    expect(await accessLogPaths(analyticsHandle)).toEqual(['/new'])
  })
})

describe('the analytics.maintenance restore wiring', () => {
  it('closeAnalyticsForRestore disarms the maintenance job and initAnalyticsDatabase re-arms it', async () => {
    let fresh: AnalyticsHandle | null = null
    vi.useFakeTimers()
    try {
      const base = vi.getTimerCount()
      await initAnalyticsDatabase(getTestDb())
      expect(vi.getTimerCount()).toBe(base + 1)

      await closeAnalyticsForRestore()
      expect(vi.getTimerCount()).toBe(base)

      fresh = await createTestAnalyticsDb()
      __resetAnalyticsEngineForTests()
      __adoptAnalyticsHandleForTests(fresh)
      await initAnalyticsDatabase(getTestDb())
      expect(vi.getTimerCount()).toBe(base + 1)
    } finally {
      stopAllScheduledJobs()
      vi.useRealTimers()
      if (fresh?.closed === false) {
        await closeTestAnalyticsDb(fresh)
      }
      __resetAnalyticsEngineForTests()
    }
  })
})
