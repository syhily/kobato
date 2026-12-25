import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { deleteGlobalSlot, getGlobalSlot, setGlobalSlot } from '@kobato/server/infra/global-slot'

const DEV_HOST_MARKER = Symbol.for('kobato.server.dev-host')
const DEV_HOST_STATE_SLOT = Symbol.for('kobato.server.dev-host-state')
const RUNTIME_REGISTRY_SLOT = Symbol.for('kobato.server.runtime-registry')

export interface DevHostState {
  readonly flags: Map<string, boolean>
  readonly values: Map<string, unknown>
  readonly disposers: Map<string, () => void>
}

function isDevHostState(value: unknown): value is DevHostState {
  return isRecord(value) && value.flags instanceof Map && value.values instanceof Map && value.disposers instanceof Map
}

function createDevHostState(): DevHostState {
  return { flags: new Map(), values: new Map(), disposers: new Map() }
}

export function devHostState(): DevHostState | undefined {
  if (getGlobalSlot(DEV_HOST_MARKER) !== true) {
    return undefined
  }
  const existing = getGlobalSlot(DEV_HOST_STATE_SLOT)
  if (isDevHostState(existing)) {
    return existing
  }
  const created = createDevHostState()
  setGlobalSlot(DEV_HOST_STATE_SLOT, created)
  return created
}

export function readDevHostFlag(key: string): boolean {
  return devHostState()?.flags.get(key) === true
}

export function writeDevHostFlag(key: string, value: boolean): void {
  devHostState()?.flags.set(key, value)
}

export function readDevHostValue(key: string): unknown {
  return devHostState()?.values.get(key)
}

export function writeDevHostValue(key: string, value: unknown): void {
  devHostState()?.values.set(key, value)
}

export function deleteDevHostValue(key: string): void {
  devHostState()?.values.delete(key)
}

export function onDevHostDispose(key: string, dispose: () => void): void {
  const state = devHostState()
  if (state === undefined) {
    return
  }
  state.disposers.get(key)?.()
  state.disposers.set(key, dispose)
}

export function enableDevHostState(): DevHostState {
  const state = createDevHostState()
  setGlobalSlot(DEV_HOST_MARKER, true)
  setGlobalSlot(DEV_HOST_STATE_SLOT, state)
  return state
}

export function disableDevHostState(): void {
  deleteGlobalSlot(DEV_HOST_MARKER)
  deleteGlobalSlot(DEV_HOST_STATE_SLOT)
}

interface RuntimeRegistry {
  entries: Map<string, unknown>
}

function isRuntimeRegistry(value: unknown): value is RuntimeRegistry {
  return isRecord(value) && value.entries instanceof Map
}

function registry(): RuntimeRegistry {
  const existing = getGlobalSlot(RUNTIME_REGISTRY_SLOT)
  if (isRuntimeRegistry(existing)) {
    return existing
  }
  const created: RuntimeRegistry = { entries: new Map() }
  setGlobalSlot(RUNTIME_REGISTRY_SLOT, created)
  return created
}

export function runtimeSingleton<T extends object>(
  key: string,
  create: () => T,
  guard: (value: unknown) => value is T,
): T {
  const store = registry().entries
  const existing: unknown = store.get(key)
  if (guard(existing)) {
    return existing
  }
  const created = create()
  store.set(key, created)
  return created
}

export function readRuntimeValue(key: string): unknown {
  return registry().entries.get(key)
}

export function writeRuntimeValue(key: string, value: unknown): void {
  registry().entries.set(key, value)
}

export function deleteRuntimeValue(key: string, expected?: unknown): void {
  const store = registry().entries
  if (expected === undefined || store.get(key) === expected) {
    store.delete(key)
  }
}
