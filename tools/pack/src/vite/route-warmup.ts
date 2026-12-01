import type { Plugin } from 'vite'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { build } from 'vite'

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

export interface WarmupManifest {
  version: number
  tier1: string[]
  tier2: string[]
}

export const DEFAULT_IDLE_SIZE_LIMIT = 100 * 1024

export const WARMUP_MANIFEST_FILE_NAME = 'warmup-manifest.json'

export const ROUTE_WARMUP_VIRTUAL_ID = 'virtual:kobato-route-warmup'

export interface RouteWarmupTiering {
  tier1Routes: readonly string[]
  tier2Prefixes: readonly string[]
}

export interface RouteWarmupPluginOptions extends RouteWarmupTiering {
  warmupEntry: string
  excludedChunkPatterns: readonly string[]
  chunksSentinel: string
  idleSizeLimit?: number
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

function matchesAny(chunk: string, patterns: readonly RegExp[]): boolean {
  const name = chunk.split('/').pop() ?? chunk
  return patterns.some((p) => p.test(name))
}

export function collectManifestChunks(
  manifest: RouteManifest,
  ids: readonly string[],
  excludePatterns: readonly RegExp[] = [],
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

export function deriveTier2RouteIds(manifest: RouteManifest, tiering: RouteWarmupTiering): string[] {
  const tier1 = new Set<string>(tiering.tier1Routes)
  return Object.keys(manifest.routes).filter(
    (id) => !tier1.has(id) && tiering.tier2Prefixes.some((prefix) => id.startsWith(prefix)),
  )
}

function loadClientManifest(clientAssetsDir: string): RouteManifest | null {
  try {
    const files = readdirSync(clientAssetsDir)
    const manifestFile = files.find((f) => f.startsWith('manifest-') && f.endsWith('.js'))
    if (!manifestFile) {
      console.error('[route-warmup] React Router client manifest not found in', clientAssetsDir)
      return null
    }

    const content = readFileSync(join(clientAssetsDir, manifestFile), 'utf-8')
    const manifest = parseClientManifest(content)
    if (!manifest) {
      console.error('[route-warmup] failed to parse the React Router client manifest')
      return null
    }
    return manifest
  } catch (err) {
    console.error('[route-warmup] failed to load the client manifest', err instanceof Error ? err.message : String(err))
    return null
  }
}

function loadChunkSizes(clientAssetsDir: string, manifest: RouteManifest): Map<string, number> {
  const sizes = new Map<string, number>()
  for (const href of collectManifestChunks(manifest, ['entry', ...Object.keys(manifest.routes)])) {
    const file = href.split('/').pop()
    if (file === undefined) {
      continue
    }
    const path = join(clientAssetsDir, file)
    if (existsSync(path)) {
      sizes.set(href, statSync(path).size)
    }
  }
  return sizes
}

const RESOLVED_VIRTUAL_ID = `\0${ROUTE_WARMUP_VIRTUAL_ID}`

export function routeWarmupPlugin(options: RouteWarmupPluginOptions): Plugin {
  const { warmupEntry, chunksSentinel } = options
  const tiering: RouteWarmupTiering = { tier1Routes: options.tier1Routes, tier2Prefixes: options.tier2Prefixes }
  const idleSizeLimit = options.idleSizeLimit ?? DEFAULT_IDLE_SIZE_LIMIT
  const excludedPatterns = options.excludedChunkPatterns.map((pattern) => new RegExp(pattern))
  let isServe = false
  let compiledWarmupPromise: Promise<string> | null = null

  function bundleWarmupScript(): Promise<string> {
    if (!compiledWarmupPromise) {
      compiledWarmupPromise = (async () => {
        const result = await build({
          configFile: false,
          logLevel: 'warn',
          resolve: { tsconfigPaths: true },
          build: {
            write: false,
            minify: true,
            sourcemap: false,
            target: 'es2020',
            rolldownOptions: {
              input: warmupEntry,
              output: { format: 'iife' },
            },
          },
        })

        const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) => ('output' in r ? r.output : []))
        for (const chunk of outputs) {
          if (chunk.type === 'chunk' && chunk.fileName.endsWith('.js')) {
            if (!chunk.code.includes(chunksSentinel)) {
              throw new Error(
                '[route-warmup] bundled inline script is missing the chunk sentinel — did the minifier config change?',
              )
            }
            return chunk.code
          }
        }
        throw new Error('[route-warmup] inline script build produced no JS chunk')
      })()
    }
    return compiledWarmupPromise
  }

  return {
    name: 'route-warmup',
    enforce: 'post',

    config(_config, { command }) {
      isServe = command === 'serve'
    },

    resolveId(id) {
      if (id === ROUTE_WARMUP_VIRTUAL_ID) {
        return RESOLVED_VIRTUAL_ID
      }
    },

    async load(id) {
      if (id !== RESOLVED_VIRTUAL_ID) {
        return
      }
      if (isServe) {
        return 'export default ""\n'
      }
      const code = await bundleWarmupScript()
      return `export default ${JSON.stringify(code)}\n`
    },

    writeBundle: {
      order: 'post',
      async handler(options, _bundle) {
        const env = unsafeCast<{ environment?: { name?: string } }>(this).environment

        if (env?.name === 'client') {
          return
        }
        if (!env && unsafeCast<{ ssr?: boolean }>(options).ssr) {
          return
        }

        const serverOutDir = options.dir
        if (!serverOutDir) {
          return
        }

        const clientAssetsDir = resolve(serverOutDir, '..', 'client', 'assets')
        if (!existsSync(clientAssetsDir)) {
          return
        }

        const manifest = loadClientManifest(clientAssetsDir)
        if (!manifest) {
          return
        }

        if (Object.keys(manifest.routes).length === 0) {
          console.error('[route-warmup] parsed manifest has 0 routes — likely a parser regression')
          return
        }

        const chunkSizes = loadChunkSizes(clientAssetsDir, manifest)

        const filterTier = (chunks: readonly string[], isIdle: boolean, excludeAlreadyIn: ReadonlySet<string>) => {
          const result: string[] = []
          for (const chunk of chunks) {
            if (excludeAlreadyIn.has(chunk)) {
              continue
            }
            if (matchesAny(chunk, excludedPatterns)) {
              continue
            }
            if (isIdle && (chunkSizes.get(chunk) ?? 0) > idleSizeLimit) {
              continue
            }
            result.push(chunk)
          }
          return [...new Set(result)]
        }

        const tier1Chunks = collectManifestChunks(manifest, tiering.tier1Routes, excludedPatterns)
        for (const imp of manifest.entry.imports) {
          tier1Chunks.push(imp)
        }

        const tier1 = filterTier(tier1Chunks, false, new Set())
        const tier2 = filterTier(
          collectManifestChunks(manifest, deriveTier2RouteIds(manifest, tiering), excludedPatterns),
          true,
          new Set(tier1),
        )

        const warmupManifest: WarmupManifest = {
          version: 1,
          tier1,
          tier2,
        }

        writeFileSync(join(clientAssetsDir, WARMUP_MANIFEST_FILE_NAME), JSON.stringify(warmupManifest, null, 2))

        const summarize = (chunks: readonly string[]) => {
          const totalKb = chunks.reduce((sum, chunk) => sum + (chunkSizes.get(chunk) ?? 0), 0) / 1024
          return `${chunks.length} chunks (~${totalKb.toFixed(0)} KB)`
        }
        console.warn(`[route-warmup] Manifest written:\n  tier1: ${summarize(tier1)}\n  tier2: ${summarize(tier2)}`)
      },
    },
  }
}
