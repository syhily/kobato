import { afterEach, describe, expect, it } from 'vitest'

import type { EnrichedAccessEvent } from '../../../src/duckdb/access-events'
import type { AnalyticsHandle } from '../../../src/duckdb/connection'

import { appendAccessEvents } from '../../../src/duckdb/access-events'
import { analyticsWriterOf, engineOf } from '../../../src/duckdb/connection'
import { closeAnalyticsDatabase, openAnalyticsDatabase } from '../../../src/duckdb/database'
import { runInAnalyticsWriterTransaction } from '../../../src/duckdb/transaction'

const handles: AnalyticsHandle[] = []

async function openHandle(): Promise<AnalyticsHandle> {
  const handle = await openAnalyticsDatabase(':memory:')
  handles.push(handle)
  return handle
}

function makeEvent(eventId: string, path = '/'): EnrichedAccessEvent {
  return {
    eventId,
    ts: new Date('2026-01-01T00:00:00Z'),
    visitorHash: 'v',
    path,
    entityType: null,
    entityId: null,
    referer: null,
    refererHost: null,
    country: null,
    region: null,
    city: null,
    latitude: null,
    longitude: null,
    timezone: null,
    language: null,
    ua: null,
    browser: null,
    browserType: null,
    os: null,
    device: null,
    deviceType: null,
    isBot: false,
  }
}

async function countEvents(handle: AnalyticsHandle): Promise<bigint> {
  const result = await engineOf(handle).reader.runAndReadAll('SELECT count(*) AS c FROM access_events')
  const count = result.getRowObjects()[0]?.c
  return typeof count === 'bigint' ? count : 0n
}

afterEach(async () => {
  for (const handle of handles.splice(0)) {
    await closeAnalyticsDatabase(handle)
  }
})

describe('analytics writer transactions', () => {
  it('rolls back every row of a batch when a later row violates the primary key', async () => {
    const handle = await openHandle()
    const writer = analyticsWriterOf(handle)
    const duplicate = '00000000-0000-4000-8000-000000000001'
    const fresh = '00000000-0000-4000-8000-000000000002'

    await expect(
      appendAccessEvents(writer, [makeEvent(duplicate, '/first'), makeEvent(duplicate, '/duplicate')]),
    ).rejects.toThrow()
    expect(await countEvents(handle)).toBe(0n)

    await appendAccessEvents(writer, [makeEvent(duplicate), makeEvent(fresh)])
    expect(await countEvents(handle)).toBe(2n)
  })

  it('serializes concurrent transactions on the same writer without nested BEGIN errors', async () => {
    const handle = await openHandle()
    const writer = analyticsWriterOf(handle)
    const ids = Array.from({ length: 8 }, (_, i) => `00000000-0000-4000-8000-${String(i + 10).padStart(12, '0')}`)

    await Promise.all(
      ids.map((id) =>
        runInAnalyticsWriterTransaction(writer, async () => {
          await engineOf(handle).writer.run('CREATE OR REPLACE TEMP TABLE tx_probe (n INTEGER)')
          await engineOf(handle).writer.run('INSERT INTO tx_probe VALUES (1)')
          await appendAccessEvents(writer, [makeEvent(id)])
        }),
      ),
    )

    expect(await countEvents(handle)).toBe(8n)
  })

  it('nests inside an outer transaction on the same writer instead of opening a second one', async () => {
    const handle = await openHandle()
    const writer = analyticsWriterOf(handle)

    await expect(
      runInAnalyticsWriterTransaction(writer, async () => {
        await appendAccessEvents(writer, [makeEvent('00000000-0000-4000-8000-000000000099')])
        throw new Error('abort outer')
      }),
    ).rejects.toThrow('abort outer')

    expect(await countEvents(handle)).toBe(0n)
  })
})
