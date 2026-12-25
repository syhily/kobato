import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { ObservabilitySettingsSlice } from '@kobato/server/domains/observability/config'
import type { TraceConfigResolution } from '@kobato/server/infra/trace/config'
import type { ExportFailure } from '@kobato/server/infra/trace/export-health'

import {
  observabilityConnectionFingerprint,
  observabilityRuntimeFingerprint,
  toTraceRuntimeSettings,
} from '@kobato/server/domains/observability/config'
import { syncObservabilityRetention } from '@kobato/server/domains/observability/retention'
import { onDevHostDispose, readDevHostFlag, writeDevHostFlag } from '@kobato/server/infra/dev-host-state'
import { getLogger } from '@kobato/server/infra/logger'
import { createTaskQueue } from '@kobato/server/infra/task-queue'
import { logTraceDiagnostics, resolveTraceConfig, traceEnvironment } from '@kobato/server/infra/trace/config'
import { lastExportFailure } from '@kobato/server/infra/trace/export-health'

const log = getLogger('observability')

type ObservabilityRuntimePhase = 'disabled' | 'unverified' | 'invalid' | 'running' | 'failed'

interface ObservabilityRuntimeStatus {
  phase: ObservabilityRuntimePhase
  fingerprint: string | null
  lastError: string | null
  lastExportError: ExportFailure | null
}

interface RuntimeState {
  phase: ObservabilityRuntimePhase
  fingerprint: string | null
  lastError: string | null
  started: boolean
}

let state: RuntimeState = { phase: 'disabled', fingerprint: null, lastError: null, started: false }
const runtimeQueue = createTaskQueue()

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error
}

const STARTED_FLAG = 'domains/observability/runtime-manager.started'

export interface ObservabilityRuntimePorts {
  startTraceRuntime?: (input: {
    resolution: TraceConfigResolution
  }) => Promise<{ started: boolean; shutdown(): Promise<void>; forceFlush(): Promise<void> }>
  stopTraceRuntime?: () => Promise<void>
  syncObservabilityRetention?: typeof syncObservabilityRetention
}

export function getObservabilityRuntimeStatus(): ObservabilityRuntimeStatus {
  return {
    phase: state.phase,
    fingerprint: state.fingerprint,
    lastError: state.lastError,
    lastExportError: lastExportFailure(),
  }
}

const POST_START_RETENTION_SYNC_DELAY_MS = 60_000
let postStartRetentionTimer: NodeJS.Timeout | null = null

function cancelPostStartRetentionSync(): void {
  if (postStartRetentionTimer !== null) {
    clearTimeout(postStartRetentionTimer)
    postStartRetentionTimer = null
  }
}

function schedulePostStartRetentionSync(
  settings: BlogSettingsBundle | null,
  ports: ObservabilityRuntimePorts = {},
): void {
  cancelPostStartRetentionSync()
  postStartRetentionTimer = setTimeout(() => {
    postStartRetentionTimer = null
    void (ports.syncObservabilityRetention ?? syncObservabilityRetention)(settings)
  }, POST_START_RETENTION_SYNC_DELAY_MS)
  postStartRetentionTimer.unref?.()
}

async function stopRuntime(ports: ObservabilityRuntimePorts = {}): Promise<void> {
  cancelPostStartRetentionSync()
  if (!state.started && !readDevHostFlag(STARTED_FLAG)) {
    return
  }
  try {
    const traceModule = await import('@kobato/server/infra/trace/runtime')
    await (ports.stopTraceRuntime ?? traceModule.stopTraceRuntime)()
  } catch (error) {
    log.warn('OpenObserve runtime stop failed; continuing with the remaining settings update', {
      error: errorName(error),
    })
  } finally {
    state = {
      ...state,
      started: false,
      phase: state.phase === 'running' ? 'disabled' : state.phase,
    }
    writeDevHostFlag(STARTED_FLAG, false)
  }
}

function describeResolutionFailure(resolution: TraceConfigResolution): string {
  const diagnostic = resolution.diagnostics[0]
  return diagnostic === undefined ? `trace-${resolution.status}` : `${diagnostic.code}: ${diagnostic.fields.join(', ')}`
}

async function startRuntime(
  site: ObservabilitySettingsSlice,
  fingerprint: string,
  settings: BlogSettingsBundle | null,
  ports: ObservabilityRuntimePorts = {},
): Promise<void> {
  const resolution = resolveTraceConfig(toTraceRuntimeSettings(site), { environment: traceEnvironment() })
  logTraceDiagnostics(resolution.diagnostics)

  if (resolution.status !== 'active' || resolution.server === null) {
    await stopRuntime()
    state = { phase: 'invalid', fingerprint, lastError: describeResolutionFailure(resolution), started: false }
    return
  }

  if (state.phase === 'running' && state.fingerprint === fingerprint && state.started) {
    return
  }

  await stopRuntime(ports)
  try {
    const traceModule = await import('@kobato/server/infra/trace/runtime')
    const handle = await (ports.startTraceRuntime ?? traceModule.startTraceRuntime)({ resolution })
    if (!handle.started) {
      state = { phase: 'failed', fingerprint, lastError: 'trace-provider-start-failed', started: false }
      return
    }
    state = { phase: 'running', fingerprint, lastError: null, started: true }
    writeDevHostFlag(STARTED_FLAG, true)
    schedulePostStartRetentionSync(settings, ports)
  } catch (error) {
    state = { phase: 'failed', fingerprint, lastError: `trace-start-failed: ${errorName(error)}`, started: false }
    writeDevHostFlag(STARTED_FLAG, false)
    log.warn('OpenObserve telemetry could not start; the site continues without it', {
      error: errorName(error),
    })
  }
}

function readSettings(settings: BlogSettingsBundle | null): ObservabilitySettingsSlice | null {
  return settings?.observability?.observability ?? null
}

async function apply(settings: BlogSettingsBundle | null, ports: ObservabilityRuntimePorts = {}): Promise<void> {
  const site = readSettings(settings)
  if (site === null) {
    await stopRuntime(ports)
    state = { phase: 'disabled', fingerprint: null, lastError: null, started: false }
    return
  }

  const fingerprint = observabilityRuntimeFingerprint(site)
  if (!site.enabled) {
    await stopRuntime(ports)
    state = { phase: 'disabled', fingerprint, lastError: null, started: false }
    return
  }

  if (site.verifiedFingerprint === '' || site.verifiedFingerprint !== observabilityConnectionFingerprint(site)) {
    if (state.phase !== 'unverified' || state.fingerprint !== fingerprint) {
      log.info('OpenObserve observability is configured but not verified; server telemetry stays off')
    }
    await stopRuntime(ports)
    state = { phase: 'unverified', fingerprint, lastError: null, started: false }
    return
  }

  await startRuntime(site, fingerprint, settings, ports)
}

export function syncObservabilityRuntime(
  settings: BlogSettingsBundle | null,
  ports: ObservabilityRuntimePorts = {},
): Promise<void> {
  return runtimeQueue
    .enqueue(() => apply(settings, ports))
    .catch((error: unknown) => {
      state = { ...state, phase: 'failed', lastError: `sync-failed: ${errorName(error)}` }
      log.warn('OpenObserve settings synchronization failed', { error: errorName(error) })
    })
}

export function resetObservabilityRuntime(): void {
  cancelPostStartRetentionSync()
  state = { phase: 'disabled', fingerprint: null, lastError: null, started: false }
  runtimeQueue.clear()
}

onDevHostDispose('domains/observability/runtime-manager', () => {
  void stopRuntime()
})
