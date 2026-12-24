import type { ReadableSpan, SpanExporter } from '@opentelemetry/sdk-trace'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TestMetricReader, dataPointsOf } from '@kobato/test/in-memory-metric-reader'
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace'
import diagnostics_channel from 'node:diagnostics_channel'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ServerTraceRuntimeConfig, TraceConfigResolution } from '../../../../../src/infra/trace/config'

import { TRACE_METRIC_NAMES } from '../../../../../src/floor/settings/telemetry/metrics'
import { __resetTraceFacadeForTests, withSpanAsync } from '../../../../../src/infra/trace/facade'
import { startTraceRuntime, stopTraceRuntime } from '../../../../../src/infra/trace/runtime'
import {
  isSqliteQueryTraceSubscribed,
  sqlOperation,
  startSqliteQueryTrace,
  stopSqliteQueryTrace,
} from '../../../../../src/infra/trace/sqlite'
import { assertString } from '../../../../utils/assert'

const CONFIG: ServerTraceRuntimeConfig = {
  endpoint: 'http://127.0.0.1:5080',
  organization: 'default',
  authorizationHeader: 'Basic dGVzdDp0ZXN0',
  sampleRate: 1,
  includeRedactedSql: false,
  otlpTracesUrl: 'http://127.0.0.1:5080/api/default/v1/traces',
  otlpMetricsUrl: 'http://127.0.0.1:5080/api/default/v1/metrics',
  logs: null,
}

function resolution(): TraceConfigResolution {
  return { status: 'active', server: CONFIG, frontend: null, frontendRelay: null, diagnostics: [] }
}

interface SpanHarness {
  exporter: SpanExporter
  spans: ReadableSpan[]
}

function createExporterHarness(): SpanHarness {
  const inner = new InMemorySpanExporter()
  const spans: ReadableSpan[] = []
  const exporter: SpanExporter = {
    export(batch, resultCallback) {
      spans.push(...batch)
      return inner.export(batch, resultCallback)
    },
    shutdown: () => inner.shutdown(),
    forceFlush: () => inner.forceFlush(),
  }
  return { exporter, spans }
}

let harness: SpanHarness
let reader: TestMetricReader
let handle: Awaited<ReturnType<typeof startTraceRuntime>>

beforeEach(async () => {
  vi.stubEnv('DEV', unsafeCast<never>(true))
  vi.stubEnv('PROD', unsafeCast<never>(false))
  __resetTraceFacadeForTests()
  stopSqliteQueryTrace()
  harness = createExporterHarness()
  reader = new TestMetricReader()
  handle = await startTraceRuntime({
    resolution: resolution(),
    spanExporter: harness.exporter,
    metricReader: reader,
  })
})

afterEach(async () => {
  stopSqliteQueryTrace()
  await stopTraceRuntime()
  __resetTraceFacadeForTests()
  vi.unstubAllEnvs()
})

function runStatements(): void {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('CREATE TABLE t (a TEXT, b INTEGER)')
    db.prepare('INSERT INTO t VALUES (?, ?)').run('secret-value', 42)
    db.prepare('SELECT * FROM t WHERE a = ?').all('secret-value')
  } finally {
    db.close()
  }
}

describe('trace sqlite — operation vocabulary', () => {
  it('maps the first SQL keyword to a fixed operation and never echoes the statement', () => {
    expect(sqlOperation('  SELECT * FROM t')).toBe('select')
    expect(sqlOperation('insert into t values (1)')).toBe('insert')
    expect(sqlOperation('WITH x AS (SELECT 1) SELECT * FROM x')).toBe('with')
    expect(sqlOperation('EXPLAIN SELECT 1')).toBe('explain')
    expect(sqlOperation('ATTACH DATABASE secret AS s')).toBe('attach')
    expect(sqlOperation('DROP TABLE secret')).toBe('drop')
    expect(sqlOperation('a string that is not SQL')).toBe('other')
  })
})

describe('trace sqlite — subscriber', () => {
  it('never subscribes implicitly under vitest', async () => {
    expect(isSqliteQueryTraceSubscribed()).toBe(false)

    await withSpanAsync('request.parent', async () => {
      runStatements()
    })
    await handle.forceFlush()

    expect(harness.spans.filter((span) => span.name === 'db.sqlite.query')).toHaveLength(0)
  })

  it('creates a child span only while a request/job span is active', async () => {
    startSqliteQueryTrace({ enabledInTests: true })
    expect(isSqliteQueryTraceSubscribed()).toBe(true)

    await withSpanAsync('request.parent', async () => {
      runStatements()
    })
    await handle.forceFlush()

    const parent = harness.spans.find((span) => span.name === 'request.parent')
    const sqlite = harness.spans.filter((span) => span.name === 'db.sqlite.query')
    expect(parent).toBeDefined()
    expect(sqlite.length).toBeGreaterThanOrEqual(3)
    for (const span of sqlite) {
      expect(span.parentSpanContext?.spanId).toBe(parent!.spanContext().spanId)
      expect(span.spanContext().traceId).toBe(parent!.spanContext().traceId)
      expect(Object.keys(span.attributes).sort()).toEqual(['db.engine', 'db.operation'])
      expect(span.attributes['db.engine']).toBe('sqlite')
      expect(['create', 'insert', 'select']).toContain(span.attributes['db.operation'])
      expect(span.status.code).not.toBe(2)
    }

    const serialized = JSON.stringify(sqlite.map((span) => span.attributes))
    expect(serialized).not.toContain('secret-value')
    expect(serialized).not.toContain('db.statement')
  })

  it('drops statements executed without an active request/job context', async () => {
    startSqliteQueryTrace({ enabledInTests: true })

    runStatements()
    await handle.forceFlush()

    expect(harness.spans.filter((span) => span.name === 'db.sqlite.query')).toHaveLength(0)
  })

  it('emits db.statement only when includeRedactedSql is on, with literals replaced and bounded', async () => {
    stopSqliteQueryTrace()
    startSqliteQueryTrace({ enabledInTests: true, includeRedactedSql: true })

    await withSpanAsync('request.parent', async () => {
      const db = new DatabaseSync(':memory:')
      try {
        db.exec('CREATE TABLE t (a TEXT)')
        db.prepare('INSERT INTO t VALUES (?)').run('secret-value')
        db.prepare('SELECT * FROM t WHERE a = ?').all('secret-value')
      } finally {
        db.close()
      }
    })
    await handle.forceFlush()

    const statements = harness.spans
      .filter((span) => span.name === 'db.sqlite.query')
      .map((span) => span.attributes['db.statement'])
    expect(statements.length).toBeGreaterThanOrEqual(3)
    for (const statement of statements) {
      expect(typeof statement).toBe('string')
      expect(assertString(statement).length).toBeLessThanOrEqual(512)
      expect(statement).not.toContain('secret-value')
      expect(statement).not.toContain("'")
    }
    expect(statements.some((statement) => String(statement).includes('INSERT INTO t VALUES (?)'))).toBe(true)
  })

  it('records DB operation count/duration with engine, operation, and outcome', async () => {
    startSqliteQueryTrace({ enabledInTests: true })

    await withSpanAsync('request.parent', async () => {
      runStatements()
    })
    await handle.forceFlush()

    const metrics = await reader.collectResourceMetrics()
    const points = dataPointsOf(metrics, TRACE_METRIC_NAMES.dbOperationCount)
    expect(points.length).toBeGreaterThanOrEqual(3)
    for (const point of points) {
      expect(point.attributes['db.engine']).toBe('sqlite')
      expect(point.attributes['db.outcome']).toBe('success')
      expect(point.attributes['db.operation']).toEqual(expect.any(String))
      expect(Object.keys(point.attributes).sort()).toEqual(['db.engine', 'db.operation', 'db.outcome'])
    }
    expect(dataPointsOf(metrics, TRACE_METRIC_NAMES.dbOperationDuration).length).toBeGreaterThan(0)
  })

  it('stops publishing after stopSqliteQueryTrace', async () => {
    startSqliteQueryTrace({ enabledInTests: true })
    stopSqliteQueryTrace()
    expect(isSqliteQueryTraceSubscribed()).toBe(false)

    await withSpanAsync('request.parent', async () => {
      runStatements()
    })
    await handle.forceFlush()

    expect(harness.spans.filter((span) => span.name === 'db.sqlite.query')).toHaveLength(0)
  })

  it('keeps one channel subscriber across module re-evaluations and unsubscribes the exact active handler', async () => {
    const activeHandlers = new Set<diagnostics_channel.ChannelListener>()
    const subscribeSpy = vi.spyOn(diagnostics_channel, 'subscribe').mockImplementation((_name, handler) => {
      activeHandlers.add(handler)
    })
    const unsubscribeSpy = vi.spyOn(diagnostics_channel, 'unsubscribe').mockImplementation((_name, handler) => {
      activeHandlers.delete(handler)
      return true
    })

    try {
      startSqliteQueryTrace({ enabledInTests: true })
      expect(activeHandlers.size).toBe(1)

      for (let i = 0; i < 5; i += 1) {
        vi.resetModules()
        const reloaded = await import('../../../../../src/infra/trace/sqlite')
        expect(reloaded.isSqliteQueryTraceSubscribed()).toBe(true)
        reloaded.startSqliteQueryTrace({ enabledInTests: true })
        expect(activeHandlers.size).toBe(1)
      }

      stopSqliteQueryTrace()
      expect(activeHandlers.size).toBe(0)
      expect(subscribeSpy).toHaveBeenCalledTimes(1)
      expect(unsubscribeSpy).toHaveBeenCalledTimes(1)
    } finally {
      subscribeSpy.mockRestore()
      unsubscribeSpy.mockRestore()
      stopSqliteQueryTrace()
    }
  })
})
