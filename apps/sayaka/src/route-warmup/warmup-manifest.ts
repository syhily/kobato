export interface WarmupRouteEntry {
  id: string
  parentId?: string
  path?: string
  index?: boolean
  chunks: string[]
}

export interface WarmupManifest {
  version: number
  entry: string[]
  routes: WarmupRouteEntry[]
  tier1: string[]
  tier2: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isWarmupRouteEntry(value: unknown): value is WarmupRouteEntry {
  if (!isRecord(value)) {
    return false
  }
  if (typeof value.id !== 'string' || !isStringArray(value.chunks)) {
    return false
  }
  if (value.parentId !== undefined && typeof value.parentId !== 'string') {
    return false
  }
  if (value.path !== undefined && typeof value.path !== 'string') {
    return false
  }
  if (value.index !== undefined && typeof value.index !== 'boolean') {
    return false
  }
  return true
}

export function isWarmupManifest(value: unknown): value is WarmupManifest {
  if (!isRecord(value)) {
    return false
  }
  if (value.version !== 2) {
    return false
  }
  if (!isStringArray(value.entry) || !isStringArray(value.tier1) || !isStringArray(value.tier2)) {
    return false
  }
  if (!Array.isArray(value.routes) || !value.routes.every((route) => isWarmupRouteEntry(route))) {
    return false
  }
  return true
}
