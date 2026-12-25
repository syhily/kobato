import type { ServerTraceRuntimeConfig, TraceConfigResolution } from '@kobato/server/infra/trace/config'
import type { ReadableSpan } from '@opentelemetry/sdk-trace'

import { openDatabase, type DatabaseHandle } from '@kobato/db/sqlite/database'
import { createAppRuntime } from '@kobato/server/infra/runtime'
import { resetTraceFacade, withSpanAsync } from '@kobato/server/infra/trace/facade'
import { startTraceRuntime, stopTraceRuntime } from '@kobato/server/infra/trace/runtime'
import { TestMetricReader } from '@kobato/test/in-memory-metric-reader'
import { SpanStatusCode } from '@opentelemetry/api'
import { ExportResultCode } from '@opentelemetry/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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

function makeScheduler() {
  const rt = createAppRuntime({
    handle: dbHandle,
    jobHistory: { start: () => 42, finish: () => undefined },
    jobDefinitions: [],
  })
  rtScheduler = rt.jobs
  return {
    registerJob(def: Parameters<typeof rt.jobs.register>[0]) {
      const handle = rt.jobs.register(def)
      return handle
    },
  }
}

function resolution(): TraceConfigResolution {
  return { status: 'active', server: CONFIG, frontend: null, frontendRelay: null, diagnostics: [] }
}

let spans: ReadableSpan[]
let handle: Awaited<ReturnType<typeof startTraceRuntime>>
let dbHandle: DatabaseHandle
let rtScheduler: import('@kobato/server/infra/runtime').AppRuntime['jobs'] | null = null

beforeEach(async () => {
  vi.stubEnv('DEV', true)
  vi.stubEnv('PROD', false)
  resetTraceFacade()
  spans = []
  const harnessed = {
    export(batch: ReadableSpan[], cb: (result: { code: number }) => void) {
      spans.push(...batch)
      cb({ code: ExportResultCode.SUCCESS })
    },
    shutdown: () => Promise.resolve(),
    forceFlush: () => Promise.resolve(),
  }
  handle = await startTraceRuntime({
    resolution: resolution(),
    spanExporter: harnessed,
    metricReader: new TestMetricReader(),
  })
  dbHandle = openDatabase(':memory:')
  vi.useFakeTimers()
})

afterEach(async () => {
  rtScheduler?.stopAll()
  if (dbHandle && !dbHandle.closed) {
    dbHandle.client.close()
  }
  vi.useRealTimers()
  await stopTraceRuntime()
  resetTraceFacade()
  vi.unstubAllEnvs()
})

describe('trace jobs — scheduler perimeter', () => {
  it('records job.run with the registered name and catalog task key, never payloads', async () => {
    makeScheduler()
      .registerJob({
        name: 'webmention-outbox',
        task: { key: 'webmention-outbox' },
        nextDelayMs: () => 10,
        run: async () => {
          await withSpanAsync('job.child', async () => 'ok')
        },
      })
      .reschedule()
    await vi.advanceTimersByTimeAsync(10)
    await handle.forceFlush()

    const job = spans.find((span) => span.name === 'job.run')
    const child = spans.find((span) => span.name === 'job.child')
    expect(job).toBeDefined()
    expect(job!.attributes).toEqual({
      'job.name': 'webmention-outbox',
      'job.task_key': 'webmention-outbox',
    })
    expect(job!.status.code).toBe(SpanStatusCode.OK)
    expect(child?.parentSpanContext?.spanId).toBe(job!.spanContext().spanId)
    expect(JSON.stringify(job!.attributes)).not.toContain('secret')
  })

  it('records an unbound job with only the registered name', async () => {
    makeScheduler()
      .registerJob({
        name: 'adhoc-sweep',
        nextDelayMs: () => 10,
        run: () => undefined,
      })
      .reschedule()
    await vi.advanceTimersByTimeAsync(10)
    await handle.forceFlush()

    const job = spans.find((span) => span.name === 'job.run')
    expect(job!.attributes).toEqual({ 'job.name': 'adhoc-sweep' })
  })

  it('marks a throwing run as an error without exporting its message', async () => {
    makeScheduler()
      .registerJob({
        name: 'backup',
        task: { key: 'backup', recordHistory: true },
        nextDelayMs: () => 10,
        run: async () => {
          throw new Error('secret backup failure')
        },
      })
      .reschedule()
    await vi.advanceTimersByTimeAsync(10)
    await handle.forceFlush()

    const job = spans.find((span) => span.name === 'job.run')
    expect(job!.status.code).toBe(SpanStatusCode.ERROR)
    expect(job!.attributes['error.type']).toBe('Error')
    expect(job!.attributes['error.category']).toBe('unknown')
    expect(JSON.stringify(job!.attributes)).not.toContain('secret backup failure')
  })
})
