import type { ServerTraceRuntimeConfig, TraceConfigResolution } from '@kobato/server/infra/trace/config'
import type { ObservableGauge } from '@opentelemetry/api'
import type { ELDHistogram } from 'node:perf_hooks'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { TRACE_METRIC_NAMES } from '@kobato/server/floor/settings/telemetry/metrics'
import { getLifecycleContainer, registerShutdownHook, unregisterShutdownHook } from '@kobato/server/infra/lifecycle'
import { resetTraceFacade, counter, isTraceActive, uninstallTraceDelegate } from '@kobato/server/infra/trace/facade'
import { isTraceRuntimeRunning, startTraceRuntime, stopTraceRuntime } from '@kobato/server/infra/trace/runtime'
import {
  isSqliteQueryTraceSubscribed,
  startSqliteQueryTrace,
  stopSqliteQueryTrace,
} from '@kobato/server/infra/trace/sqlite'
import { TestMetricReader, dataPointsOf } from '@kobato/test/in-memory-metric-reader'
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace'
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

function resolution(): TraceConfigResolution {
  return { status: 'active', server: CONFIG, frontend: null, frontendRelay: null, diagnostics: [] }
}

function fakeMonitor(): { monitor: ELDHistogram; enable: ReturnType<typeof vi.fn>; disable: ReturnType<typeof vi.fn> } {
  const enable = vi.fn()
  const disable = vi.fn()
  return { monitor: testFixture<ELDHistogram>({ enable, disable, mean: 1 }), enable, disable }
}

function fakeGauge(addCallback: (callback: unknown) => void = vi.fn()): ObservableGauge {
  return testFixture<ObservableGauge>({ addCallback })
}

beforeEach(() => {
  vi.stubEnv('DEV', true)
  vi.stubEnv('PROD', false)
  resetTraceFacade()
  stopSqliteQueryTrace()
})

afterEach(async () => {
  await stopTraceRuntime()
  stopSqliteQueryTrace()
  resetTraceFacade()
  vi.unstubAllEnvs()
})

describe('trace runtime lifecycle — event-loop observer failure', () => {
  it('disables an enabled monitor exactly once when gauge creation throws, and can restart', async () => {
    const failed = fakeMonitor()
    const reader = new TestMetricReader()
    const failedHandle = await startTraceRuntime({
      resolution: resolution(),
      spanExporter: new InMemorySpanExporter(),
      metricReader: reader,
      eventLoopObserver: {
        createMonitor: () => failed.monitor,
        createGauge: () => {
          throw new Error('gauge creation failed')
        },
      },
    })

    expect(failedHandle.started).toBe(true)
    expect(isTraceRuntimeRunning()).toBe(true)
    expect(failed.enable).toHaveBeenCalledTimes(1)
    expect(failed.disable).toHaveBeenCalledTimes(1)

    counter(TRACE_METRIC_NAMES.httpServerRequests).add(1, {
      'http.request.method': 'GET',
      'http.route': '/',
      'http.response.status_code': 200,
    })
    const metrics = await reader.collectResourceMetrics()
    expect(dataPointsOf(metrics, TRACE_METRIC_NAMES.httpServerRequests)).toHaveLength(1)
    expect(dataPointsOf(metrics, TRACE_METRIC_NAMES.eventLoopDelay)).toHaveLength(0)

    await failedHandle.shutdown()
    expect(failed.disable).toHaveBeenCalledTimes(1)

    const healthy = fakeMonitor()
    const restarted = await startTraceRuntime({
      resolution: resolution(),
      spanExporter: new InMemorySpanExporter(),
      metricReader: new TestMetricReader(),
      eventLoopObserver: {
        createMonitor: () => healthy.monitor,
        createGauge: () => fakeGauge(),
      },
    })

    expect(restarted.started).toBe(true)
    expect(failed.disable).toHaveBeenCalledTimes(1)
    expect(healthy.enable).toHaveBeenCalledTimes(1)

    await stopTraceRuntime()
    expect(healthy.disable).toHaveBeenCalledTimes(1)
  })

  it('disables the registered monitor when enable itself throws', async () => {
    const failed = fakeMonitor()
    failed.enable.mockImplementationOnce(() => {
      throw new Error('enable failed')
    })
    const handle = await startTraceRuntime({
      resolution: resolution(),
      spanExporter: new InMemorySpanExporter(),
      metricReader: new TestMetricReader(),
      eventLoopObserver: {
        createMonitor: () => failed.monitor,
        createGauge: () => fakeGauge(),
      },
    })

    expect(handle.started).toBe(true)
    expect(failed.enable).toHaveBeenCalledTimes(1)
    expect(failed.disable).toHaveBeenCalledTimes(1)

    await handle.shutdown()
    expect(failed.disable).toHaveBeenCalledTimes(1)
  })

  it('disables an enabled monitor exactly once when addCallback throws', async () => {
    const failed = fakeMonitor()
    const addCallback = vi.fn(() => {
      throw new Error('addCallback failed')
    })
    const handle = await startTraceRuntime({
      resolution: resolution(),
      spanExporter: new InMemorySpanExporter(),
      metricReader: new TestMetricReader(),
      eventLoopObserver: {
        createMonitor: () => failed.monitor,
        createGauge: () => fakeGauge(addCallback),
      },
    })

    expect(handle.started).toBe(true)
    expect(addCallback).toHaveBeenCalledTimes(1)
    expect(failed.enable).toHaveBeenCalledTimes(1)
    expect(failed.disable).toHaveBeenCalledTimes(1)

    await handle.shutdown()
    expect(failed.disable).toHaveBeenCalledTimes(1)
  })
})

describe('trace runtime lifecycle — stop cleanup isolation', () => {
  it('continues every cleanup step after failures, never rejects, and is idempotent', async () => {
    const monitor = fakeMonitor()
    const uninstall = vi.fn((delegate: Parameters<typeof uninstallTraceDelegate>[0]) => {
      uninstallTraceDelegate(delegate)
      throw new Error('uninstall failed')
    })
    const unregister = vi.fn((hook: Parameters<typeof unregisterShutdownHook>[0]) => {
      unregisterShutdownHook(hook)
      throw new Error('unregister failed')
    })
    const stopSqlite = vi.fn(() => {
      stopSqliteQueryTrace()
      throw new Error('sqlite stop failed')
    })
    const disableMonitor = vi.fn((value: ELDHistogram | null) => {
      value?.disable()
      throw new Error('monitor disable failed')
    })
    const stopOrpc = vi.fn()
    const startOrpc = vi.fn(() => stopOrpc)
    const hookBaseline = getLifecycleContainer().hooks.length

    const handle = await startTraceRuntime({
      resolution: resolution(),
      spanExporter: new InMemorySpanExporter(),
      metricReader: new TestMetricReader(),
      eventLoopObserver: {
        createMonitor: () => monitor.monitor,
        createGauge: () => fakeGauge(),
      },
      lifecycle: {
        startOrpcInstrumentation: startOrpc,
        uninstallTraceDelegate: uninstall,
        unregisterShutdownHook: unregister,
        stopSqliteQueryTrace: stopSqlite,
        disableMonitor,
      },
    })

    expect(handle.started).toBe(true)
    expect(startOrpc).toHaveBeenCalledTimes(1)
    expect(getLifecycleContainer().hooks).toHaveLength(hookBaseline + 1)

    await expect(stopTraceRuntime()).resolves.toBeUndefined()

    expect(stopOrpc).toHaveBeenCalledTimes(1)
    expect(uninstall).toHaveBeenCalledTimes(1)
    expect(unregister).toHaveBeenCalledTimes(1)
    expect(stopSqlite).toHaveBeenCalledTimes(1)
    expect(disableMonitor).toHaveBeenCalledTimes(1)
    expect(monitor.disable).toHaveBeenCalledTimes(1)
    expect(isTraceRuntimeRunning()).toBe(false)
    expect(isTraceActive()).toBe(false)
    expect(isSqliteQueryTraceSubscribed()).toBe(false)
    expect(getLifecycleContainer().hooks).toHaveLength(hookBaseline)

    await stopTraceRuntime()
    await handle.shutdown()
    expect(uninstall).toHaveBeenCalledTimes(1)
    expect(monitor.disable).toHaveBeenCalledTimes(1)
  })
})

describe('trace runtime lifecycle — startup rollback', () => {
  it('rolls back every resource when the SQLite subscriber throws, and can restart', async () => {
    const monitor = fakeMonitor()
    let shutdownCalls = 0
    class CountingShutdownReader extends TestMetricReader {
      protected override async onShutdown(): Promise<void> {
        shutdownCalls += 1
      }
    }
    const reader = new CountingShutdownReader()
    const hookBaseline = getLifecycleContainer().hooks.length

    const handle = await startTraceRuntime({
      resolution: resolution(),
      spanExporter: new InMemorySpanExporter(),
      metricReader: reader,
      eventLoopObserver: {
        createMonitor: () => monitor.monitor,
        createGauge: () => fakeGauge(),
      },
      lifecycle: {
        startSqliteQueryTrace: (options) => {
          startSqliteQueryTrace({ ...options, enabledInTests: true })
          throw new Error('sqlite subscription failed')
        },
      },
    })

    expect(handle.started).toBe(false)
    expect(isTraceRuntimeRunning()).toBe(false)
    expect(isTraceActive()).toBe(false)
    expect(isSqliteQueryTraceSubscribed()).toBe(false)
    expect(monitor.disable).toHaveBeenCalledTimes(1)
    expect(shutdownCalls).toBeGreaterThanOrEqual(1)
    expect(getLifecycleContainer().hooks).toHaveLength(hookBaseline)

    await handle.shutdown()
    await handle.forceFlush()
    expect(monitor.disable).toHaveBeenCalledTimes(1)

    const restarted = await startTraceRuntime({
      resolution: resolution(),
      spanExporter: new InMemorySpanExporter(),
      metricReader: new TestMetricReader(),
    })
    expect(restarted.started).toBe(true)
    expect(isTraceRuntimeRunning()).toBe(true)
    await stopTraceRuntime()
    expect(isTraceRuntimeRunning()).toBe(false)
  })

  it('unregisters a hook registered before a throwing registration and cleans the rest', async () => {
    const monitor = fakeMonitor()
    let shutdownCalls = 0
    class CountingShutdownReader extends TestMetricReader {
      protected override async onShutdown(): Promise<void> {
        shutdownCalls += 1
      }
    }
    const reader = new CountingShutdownReader()
    const hookBaseline = getLifecycleContainer().hooks.length

    const handle = await startTraceRuntime({
      resolution: resolution(),
      spanExporter: new InMemorySpanExporter(),
      metricReader: reader,
      eventLoopObserver: {
        createMonitor: () => monitor.monitor,
        createGauge: () => fakeGauge(),
      },
      lifecycle: {
        startSqliteQueryTrace: (options) => {
          startSqliteQueryTrace({ ...options, enabledInTests: true })
        },
        registerShutdownHook: (hook, priority) => {
          registerShutdownHook(hook, priority)
          throw new Error('hook registration failed')
        },
      },
    })

    expect(handle.started).toBe(false)
    expect(isTraceRuntimeRunning()).toBe(false)
    expect(isTraceActive()).toBe(false)
    expect(isSqliteQueryTraceSubscribed()).toBe(false)
    expect(monitor.disable).toHaveBeenCalledTimes(1)
    expect(shutdownCalls).toBeGreaterThanOrEqual(1)
    expect(getLifecycleContainer().hooks).toHaveLength(hookBaseline)

    const restarted = await startTraceRuntime({
      resolution: resolution(),
      spanExporter: new InMemorySpanExporter(),
      metricReader: new TestMetricReader(),
    })
    expect(restarted.started).toBe(true)
    await stopTraceRuntime()
    expect(getLifecycleContainer().hooks).toHaveLength(hookBaseline)
  })
})
