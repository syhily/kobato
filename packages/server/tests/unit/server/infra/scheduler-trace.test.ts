import type { ServerTraceRuntimeConfig, TraceConfigResolution } from '@kobato/server/infra/trace/config'
import type { ReadableSpan } from '@opentelemetry/sdk-trace'

import { SpanStatusCode } from '@opentelemetry/api'
import { ExportResultCode } from '@opentelemetry/core'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const recorder = await import('@kobato/server/infra/db/job-run-recorder')
const startJobRun = vi.spyOn(recorder, 'startJobRun').mockImplementation(() => unsafeCast<never>(42))
const finishJobRun = vi.spyOn(recorder, 'finishJobRun').mockImplementation(() => unsafeCast<never>(undefined))

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { registerJob, rescheduleJob, stopAllScheduledJobs } from '@kobato/server/infra/job-registry'
import { __resetTraceFacadeForTests, withSpanAsync } from '@kobato/server/infra/trace/facade'
import { startTraceRuntime, stopTraceRuntime } from '@kobato/server/infra/trace/runtime'
import { TestMetricReader } from '@kobato/test/in-memory-metric-reader'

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

let spans: ReadableSpan[]
let handle: Awaited<ReturnType<typeof startTraceRuntime>>

beforeEach(async () => {
  vi.stubEnv('DEV', unsafeCast<never>(true))
  vi.stubEnv('PROD', unsafeCast<never>(false))
  __resetTraceFacadeForTests()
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
  vi.useFakeTimers()
})

afterEach(async () => {
  stopAllScheduledJobs()
  vi.useRealTimers()
  await stopTraceRuntime()
  __resetTraceFacadeForTests()
  vi.unstubAllEnvs()
})

describe('trace jobs — scheduler perimeter', () => {
  it('records job.run with the registered name and catalog task key, never payloads', async () => {
    registerJob({
      name: 'webmention-outbox',
      task: { key: 'webmention-outbox' },
      nextDelayMs: () => 10,
      run: async () => {
        await withSpanAsync('job.child', async () => 'ok')
      },
    })
    rescheduleJob('webmention-outbox')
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
    registerJob({
      name: 'adhoc-sweep',
      nextDelayMs: () => 10,
      run: () => undefined,
    })
    rescheduleJob('adhoc-sweep')
    await vi.advanceTimersByTimeAsync(10)
    await handle.forceFlush()

    const job = spans.find((span) => span.name === 'job.run')
    expect(job!.attributes).toEqual({ 'job.name': 'adhoc-sweep' })
  })

  it('marks a throwing run as an error without exporting its message', async () => {
    registerJob({
      name: 'backup',
      task: { key: 'backup', recordHistory: true },
      nextDelayMs: () => 10,
      run: async () => {
        throw new Error('secret backup failure')
      },
    })
    rescheduleJob('backup')
    await vi.advanceTimersByTimeAsync(10)
    await handle.forceFlush()

    const job = spans.find((span) => span.name === 'job.run')
    expect(job!.status.code).toBe(SpanStatusCode.ERROR)
    expect(job!.attributes['error.type']).toBe('Error')
    expect(job!.attributes['error.category']).toBe('unknown')
    expect(JSON.stringify(job!.attributes)).not.toContain('secret backup failure')
  })
})

afterAll(() => {
  startJobRun.mockRestore()
  finishJobRun.mockRestore()
})
