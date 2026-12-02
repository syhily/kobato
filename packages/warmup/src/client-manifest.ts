import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export interface RouteManifestEntry {
  module: string
  imports: string[]
}

export interface RouteManifestRoute {
  id: string
  parentId?: string
  path?: string
  index?: boolean
  module: string
  imports: string[]
  clientActionModule?: string
  clientLoaderModule?: string
  clientMiddlewareModule?: string
  hydrateFallbackModule?: string
}

export interface RouteManifest {
  entry: RouteManifestEntry
  routes: Record<string, RouteManifestRoute>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isRouteManifestRoute(value: unknown): value is RouteManifestRoute {
  if (!isRecord(value)) {
    return false
  }
  return (
    typeof value.id === 'string' &&
    typeof value.module === 'string' &&
    isStringArray(value.imports) &&
    (value.parentId === undefined || typeof value.parentId === 'string') &&
    (value.path === undefined || typeof value.path === 'string') &&
    (value.index === undefined || typeof value.index === 'boolean') &&
    (value.clientActionModule === undefined || typeof value.clientActionModule === 'string') &&
    (value.clientLoaderModule === undefined || typeof value.clientLoaderModule === 'string') &&
    (value.clientMiddlewareModule === undefined || typeof value.clientMiddlewareModule === 'string') &&
    (value.hydrateFallbackModule === undefined || typeof value.hydrateFallbackModule === 'string')
  )
}

function isRouteManifest(value: unknown): value is RouteManifest {
  if (!isRecord(value)) {
    return false
  }
  const entry = value.entry
  if (!isRecord(entry) || typeof entry.module !== 'string' || !isStringArray(entry.imports)) {
    return false
  }
  const routes = value.routes
  if (!isRecord(routes)) {
    return false
  }
  for (const route of Object.values(routes)) {
    if (!isRouteManifestRoute(route)) {
      return false
    }
  }
  return true
}

export function parseClientManifest(content: string): RouteManifest | null {
  const prefix = 'window.__reactRouterManifest='
  if (!content.startsWith(prefix)) {
    return null
  }
  try {
    const jsonText = content.slice(prefix.length).replace(/;\s*$/, '')
    const parsed: unknown = JSON.parse(jsonText)
    if (!isRouteManifest(parsed)) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

function matchesAny(chunk: string, patterns: RegExp[]): boolean {
  const name = chunk.split('/').pop() ?? chunk
  return patterns.some((p) => p.test(name))
}

export function collectManifestChunks(
  manifest: RouteManifest,
  ids: string[],
  excludePatterns: RegExp[] = [],
): string[] {
  const chunks = new Set<string>()
  const add = (chunk: string) => {
    if (!matchesAny(chunk, excludePatterns)) {
      chunks.add(chunk)
    }
  }
  for (const id of ids) {
    if (id === 'entry') {
      const entry = manifest.entry
      if (entry) {
        add(entry.module)
        for (const imp of entry.imports) {
          add(imp)
        }
      }
      continue
    }
    const route = manifest.routes[id]
    if (!route) {
      continue
    }
    add(route.module)
    for (const imp of route.imports) {
      add(imp)
    }
    for (const extra of [
      route.clientActionModule,
      route.clientLoaderModule,
      route.clientMiddlewareModule,
      route.hydrateFallbackModule,
    ]) {
      if (extra) {
        add(extra)
      }
    }
  }
  return [...chunks]
}

export function readClientManifest(assetsDir: string): RouteManifest | null {
  try {
    if (!existsSync(assetsDir)) {
      return null
    }
    const manifestFile = readdirSync(assetsDir).find((f) => f.startsWith('manifest-') && f.endsWith('.js'))
    if (!manifestFile) {
      return null
    }
    return parseClientManifest(readFileSync(join(assetsDir, manifestFile), 'utf8'))
  } catch {
    return null
  }
}
