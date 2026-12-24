import type { ServerTraceRuntimeConfig, TraceConfigResolution } from '@kobato/server/infra/trace/config'
import type { ReadableSpan } from '@opentelemetry/sdk-trace'

import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import z from 'zod'

const fileStoreMock = vi.hoisted(() => ({
  getItemWithExpiry: vi.fn<(bucket: string, key: string) => Promise<{ value: unknown; expiresAtMs: number } | null>>(),
  getItemRawWithExpiry:
    vi.fn<(bucket: string, key: string) => Promise<{ value: Buffer; expiresAtMs: number } | null>>(),
  removeItem: vi.fn<(bucket: string, key: string) => Promise<void>>(),
  setItem: vi.fn<(bucket: string, key: string, value: unknown, opts: unknown) => Promise<string>>(),
  setItemRaw: vi.fn<(bucket: string, key: string, value: Buffer, opts: unknown) => Promise<void>>(),
  readGeneration: vi.fn<(bucket: string) => Promise<number>>(),
  bumpGeneration: vi.fn<(bucket: string) => number>(),
  unlinkBucketEntriesSync: vi.fn<(bucket: string) => number>(),
  trashBucketSync: vi.fn<(bucket: string) => void>(),
}))

vi.mock('@kobato/server/infra/cache/file-store', () => fileStoreMock)
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TRACE_METRIC_NAMES } from '@kobato/server/floor/settings/telemetry/metrics'
import { __resetMemoryCacheForTests } from '@kobato/server/infra/cache/memory-store'
import { get, through } from '@kobato/server/infra/cache/registry'
import { __resetTraceFacadeForTests } from '@kobato/server/infra/trace/facade'
import { startTraceRuntime, stopTraceRuntime } from '@kobato/server/infra/trace/runtime'
import { TestMetricReader, dataPointsOf, pointValue } from '@kobato/test/in-memory-metric-reader'

const strValueSchema = z.string().trim()
const boolValueSchema = z.boolean()
// oxlint-disable-next-line zod/prefer-string-schema-with-trim -- object key schema
const keyStringSchema = z.string()
const stringRecordSchema = z.record(keyStringSchema, strValueSchema)
const stringOrRecordSchema = z.union([stringRecordSchema, strValueSchema])
const boolRecordSchema = z.record(keyStringSchema, boolValueSchema)
const boolOrStringSchema = z.union([boolRecordSchema, strValueSchema])

const zodSchema1 = verbatimStringSchema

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

let spanExporter: InMemorySpanExporter
let spans: ReadableSpan[]
let reader: TestMetricReader
let handle: Awaited<ReturnType<typeof startTraceRuntime>>

beforeEach(async () => {
  vi.stubEnv('DEV', unsafeCast<never>(true))
  __resetTraceFacadeForTests()
  __resetMemoryCacheForTests()
  fileStoreMock.getItemWithExpiry.mockResolvedValue(null)
  fileStoreMock.getItemRawWithExpiry.mockResolvedValue(null)
  fileStoreMock.removeItem.mockResolvedValue(undefined)
  fileStoreMock.setItem.mockImplementation(async (_bucket, _key, value) => JSON.stringify(value))
  fileStoreMock.setItemRaw.mockResolvedValue(undefined)
  fileStoreMock.readGeneration.mockResolvedValue(0)
  fileStoreMock.bumpGeneration.mockReturnValue(1)
  fileStoreMock.unlinkBucketEntriesSync.mockReturnValue(0)
  fileStoreMock.trashBucketSync.mockReturnValue(undefined)

  spanExporter = new InMemorySpanExporter()
  spans = []
  const exporter = {
    export(batch: ReadableSpan[], cb: (result: { code: number }) => void) {
      spans.push(...batch)
      return spanExporter.export(batch, unsafeCast<never>(cb))
    },
    shutdown: () => spanExporter.shutdown(),
    forceFlush: () => spanExporter.forceFlush(),
  }
  reader = new TestMetricReader()
  handle = await startTraceRuntime({ resolution: resolution(), spanExporter: exporter, metricReader: reader })
})

afterEach(async () => {
  await stopTraceRuntime()
  __resetTraceFacadeForTests()
  vi.unstubAllEnvs()
})

function lookupSpans(): ReadableSpan[] {
  return spans.filter((span) => span.name === 'cache.lookup')
}

describe('cache registry trace — lookup boundary', () => {
  it('records a hit with bucket/result/coalesced and never the key or params', async () => {
    fileStoreMock.getItemWithExpiry.mockResolvedValue({ value: { secret: 'cached-payload' }, expiresAtMs: 0 })

    const value = await through(
      'sitemap',
      { settingsRevision: 'secret-revision' },
      stringOrRecordSchema,
      async () => 'loaded',
    )
    await handle.forceFlush()

    expect(value).toEqual({ secret: 'cached-payload' })
    const [span] = lookupSpans()
    expect(span).toBeDefined()
    expect(span!.attributes).toEqual({
      'cache.bucket': 'sitemap',
      'cache.result': 'hit',
      'cache.coalesced': false,
    })
    const serialized = JSON.stringify(span!.attributes)
    expect(serialized).not.toContain('secret-revision')
    expect(serialized).not.toContain('sitemap:xml')
    expect(serialized).not.toContain('cached-payload')
  })

  it('records a miss when the loader runs, and a coalesced join shares the load', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    fileStoreMock.getItemWithExpiry.mockImplementation(async () => {
      await gate
      return null
    })
    const loader = vi.fn(async () => 'loaded')

    const first = get('sitemap', { settingsRevision: 'rev' }, zodSchema1.trim())
    const second = get('sitemap', { settingsRevision: 'rev' }, zodSchema1.trim())
    release()
    await Promise.all([first, second])
    await handle.forceFlush()

    const lookups = lookupSpans()
    expect(lookups).toHaveLength(2)
    expect(lookups.map((span) => span.attributes['cache.result'])).toEqual(['miss', 'miss'])
    expect(lookups.map((span) => span.attributes['cache.coalesced'])).toEqual([false, true])
    expect(fileStoreMock.getItemWithExpiry).toHaveBeenCalledTimes(1)
    expect(loader).not.toHaveBeenCalled()
  })

  it('keeps exactly one cache.lookup when the fire-and-forget write rejects', async () => {
    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown) => unhandled.push(reason)
    process.on('unhandledRejection', onUnhandled)
    try {
      fileStoreMock.setItem.mockRejectedValue(new Error('disk down'))

      const value = await through(
        'sitemap',
        { settingsRevision: 'secret-revision' },
        zodSchema1.trim(),
        async () => 'secret-payload',
      )
      expect(value).toBe('secret-payload')

      await new Promise((resolve) => setImmediate(resolve))
      await handle.forceFlush()
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
    expect(unhandled).toEqual([])

    const cacheSpans = spans.filter((span) => span.name.startsWith('cache'))
    expect(cacheSpans.map((span) => span.name)).toEqual(['cache.lookup'])
    const [span] = lookupSpans()
    expect(span!.attributes).toEqual({
      'cache.bucket': 'sitemap',
      'cache.result': 'miss',
      'cache.coalesced': false,
    })
    const serialized = JSON.stringify(span!.attributes)
    expect(serialized).not.toContain('secret-revision')
    expect(serialized).not.toContain('sitemap:xml')
    expect(serialized).not.toContain('secret-payload')

    const metrics = await reader.collectResourceMetrics()
    expect(dataPointsOf(metrics, TRACE_METRIC_NAMES.cacheLookupCount)).toHaveLength(1)
  })

  it('records the cache lookup count metric with the same closed attributes', async () => {
    fileStoreMock.getItemWithExpiry.mockResolvedValue(null)

    await through('sitemap', { settingsRevision: 'rev' }, zodSchema1.trim(), async () => 'loaded')
    await handle.forceFlush()

    const metrics = await reader.collectResourceMetrics()
    const points = dataPointsOf(metrics, TRACE_METRIC_NAMES.cacheLookupCount)
    expect(points).toHaveLength(1)
    expect(points[0]!.attributes).toEqual({
      'cache.bucket': 'sitemap',
      'cache.result': 'miss',
      'cache.coalesced': false,
    })
  })

  it('records an L1 hit as a cache hit without a second disk read', async () => {
    fileStoreMock.getItemWithExpiry.mockResolvedValue({ value: { cached: true }, expiresAtMs: 0 })
    const loader = vi.fn(async () => 'loaded')

    await through('sitemap', { settingsRevision: 'rev' }, boolOrStringSchema, loader)
    const second = await through('sitemap', { settingsRevision: 'rev' }, boolOrStringSchema, loader)
    await handle.forceFlush()

    expect(second).toEqual({ cached: true })
    expect(fileStoreMock.getItemWithExpiry).toHaveBeenCalledTimes(1)
    expect(loader).not.toHaveBeenCalled()
    expect(lookupSpans().map((span) => span.attributes['cache.result'])).toEqual(['hit', 'hit'])

    const points = dataPointsOf(await reader.collectResourceMetrics(), TRACE_METRIC_NAMES.cacheLookupCount)
    expect(points).toHaveLength(1)
    expect(points[0]!.attributes).toEqual({
      'cache.bucket': 'sitemap',
      'cache.result': 'hit',
      'cache.coalesced': false,
    })
    expect(pointValue(points[0]!)).toBe(2)
  })
})
