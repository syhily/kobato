import type { EnrichedAccessEvent } from '@kobato/db/duckdb/access-events'
import type { AnalyticsHandle } from '@kobato/db/duckdb/connection'
import type { DeviceEnvServerRow } from '@kobato/db/duckdb/device-env'
import type { DatabaseHandle } from '@kobato/db/sqlite/database'

import { engineOf } from '@kobato/db/duckdb/connection'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AccessLogItem } from '../../../../../../src/domains/analytics/services/batcher'

import {
  __adoptAnalyticsHandleForTests,
  __resetAnalyticsEngineForTests,
} from '../../../../../../src/bootstrap/analytics-lifecycle'
import { closeTestAnalyticsDb, createTestAnalyticsDb } from '../../../../../utils/analytics-db'
import { getTestDatabaseHandle } from '../../../../../utils/integration-db'

let analyticsHandle: AnalyticsHandle

import {
  flushAccessLog,
  pushAccessEvent,
  replayDeadLetterAccessLog,
} from '../../../../../../src/domains/analytics/services/batcher'
import { initAllBatchers, resetAllBatchers } from '../../../../../../src/infra/db/batcher-registry'

let handle: DatabaseHandle

function makeEvent(overrides: Partial<EnrichedAccessEvent> = {}): EnrichedAccessEvent {
  return {
    eventId: '00000000-0000-4000-8000-0000000000aa',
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

function makeEnvServer(overrides: Partial<DeviceEnvServerRow> = {}): DeviceEnvServerRow {
  return {
    eventId: '00000000-0000-4000-8000-0000000000aa',
    timestamp: new Date('2024-01-01T00:00:00Z'),
    uaFullVersion: '141.0.7390.55',
    platform: 'macOS',
    platformVersion: '15.1.0',
    model: 'MacBook Pro',
    mobile: false,
    brands: '',
    arch: 'arm',
    bitness: '64',
    formFactors: '"Desktop"',
    acceptLanguage: 'zh-CN,zh;q=0.9',
    ...overrides,
  }
}

function makeItem(
  eventOverrides: Partial<EnrichedAccessEvent> = {},
  envServer: DeviceEnvServerRow | null = makeEnvServer(),
): AccessLogItem {
  return { event: makeEvent(eventOverrides), envServer }
}

describe('analytics batcher (DuckDB appender)', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    await resetAllBatchers()
    if (analyticsHandle?.closed === false) {
      await closeTestAnalyticsDb(analyticsHandle)
    }
    handle = getTestDatabaseHandle()
    analyticsHandle = await createTestAnalyticsDb()
    __resetAnalyticsEngineForTests()
    __adoptAnalyticsHandleForTests(analyticsHandle)
    await engineOf(analyticsHandle).writer.run('DELETE FROM access_events')
    await engineOf(analyticsHandle).writer.run('DELETE FROM device_env_server')
    initAllBatchers(handle)
  })

  afterAll(async () => {
    await resetAllBatchers()
    __resetAnalyticsEngineForTests()
    await closeTestAnalyticsDb(analyticsHandle)
  })

  it('flushes an empty batch immediately', async () => {
    const result = await flushAccessLog()
    expect(result).toEqual({ committed: 0, deadLettered: 0 })
  })

  it('pushes and flushes events into DuckDB access_events', async () => {
    pushAccessEvent(makeItem())
    const result = await flushAccessLog()
    expect(result).toEqual({ committed: 1, deadLettered: 0 })

    const rows = await engineOf(analyticsHandle).reader.runAndReadAll(
      'SELECT event_id::VARCHAR AS eventId, blob1 AS path, index1, is_bot FROM access_events',
    )
    const objects = rows.getRowObjects()
    expect(objects).toHaveLength(1)
    expect(objects[0]).toEqual({
      eventId: '00000000-0000-4000-8000-0000000000aa',
      path: '/',
      index1: 'post:1',
      is_bot: false,
    })
  })

  it('writes the paired device_env_server row in the same flush', async () => {
    pushAccessEvent(makeItem())
    await flushAccessLog()

    const rows = await engineOf(analyticsHandle).reader.runAndReadAll(
      'SELECT event_id::VARCHAR AS eventId, platform, arch, accept_language AS acceptLanguage FROM device_env_server',
    )
    expect(rows.getRowObjects()).toEqual([
      {
        eventId: '00000000-0000-4000-8000-0000000000aa',
        platform: 'macOS',
        arch: 'arm',
        acceptLanguage: 'zh-CN,zh;q=0.9',
      },
    ])
  })

  it('rolls back access_events when the paired device_env_server write fails', async () => {
    await engineOf(analyticsHandle).writer.run(
      `INSERT INTO device_env_server (event_id, timestamp) VALUES ('00000000-0000-4000-8000-0000000000ee', to_timestamp(0))`,
    )

    const item = makeItem(
      { eventId: '00000000-0000-4000-8000-0000000000bb', path: '/must-not-orphan' },
      makeEnvServer({ eventId: '00000000-0000-4000-8000-0000000000ee' }),
    )
    pushAccessEvent(item)
    const failed = await flushAccessLog()
    expect(failed.deadLettered).toBe(1)
    expect(failed.committed).toBe(0)

    const events = await engineOf(analyticsHandle).reader.runAndReadAll(
      `SELECT count(*) AS c FROM access_events WHERE blob1 = '/must-not-orphan'`,
    )
    expect(events.getRowObjects()[0]?.c).toBe(0n)

    const retryItem = makeItem(
      { eventId: '00000000-0000-4000-8000-0000000000bb', path: '/must-not-orphan' },
      makeEnvServer({ eventId: '00000000-0000-4000-8000-0000000000bb' }),
    )
    pushAccessEvent(retryItem)
    expect(await flushAccessLog()).toEqual({ committed: 1, deadLettered: 0 })
    const retried = await engineOf(analyticsHandle).reader.runAndReadAll(
      `SELECT count(*) AS c FROM access_events WHERE blob1 = '/must-not-orphan'`,
    )
    expect(retried.getRowObjects()[0]?.c).toBe(1n)
  })

  it('skips the sidecar append for a legacy item (envServer null)', async () => {
    pushAccessEvent(makeItem({}, null))
    await flushAccessLog()

    const rows = await engineOf(analyticsHandle).reader.runAndReadAll('SELECT count(*) AS c FROM device_env_server')
    expect(rows.getRowObjects()[0]?.c).toBe(0n)
  })

  it('throws when pushing before initialization', async () => {
    await resetAllBatchers()
    expect(() => pushAccessEvent(makeItem())).toThrow('not initialized')
  })

  it('replays dead-letter events (none on disk → no-op)', async () => {
    const result = await replayDeadLetterAccessLog('/nonexistent')
    expect(result.replayed).toBe(0)
  })

  it('replays a legacy flat dead-letter line: mints an event id and skips the sidecar', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kobato-dead-letter-'))
    const path = join(dir, 'access-log.ndjson')
    writeFileSync(
      path,
      `${JSON.stringify({ ...makeEvent(), eventId: undefined, ts: '2024-01-01T00:00:00.000Z' })}\n`,
      'utf-8',
    )
    try {
      expect(await replayDeadLetterAccessLog(path)).toEqual({ replayed: 1, failed: 0 })
      await flushAccessLog()

      const rows = await engineOf(analyticsHandle).reader.runAndReadAll(
        'SELECT event_id::VARCHAR AS eventId, blob1 AS path FROM access_events',
      )
      const eventRows = rows.getRowObjects()
      expect(eventRows).toHaveLength(1)
      expect(eventRows[0]!.path).toBe('/')
      expect(eventRows[0]!.eventId).toMatch(/^[0-9a-f-]{36}$/)

      const envRows = await engineOf(analyticsHandle).reader.runAndReadAll(
        'SELECT count(*) AS c FROM device_env_server',
      )
      expect(envRows.getRowObjects()[0]?.c).toBe(0n)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
