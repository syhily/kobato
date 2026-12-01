import type { Plugin } from 'vite'

import { collectManifestChunks, readClientManifest, type RouteManifestRoute } from '@kobato/warmup/client-manifest'
import { CHUNKS_SENTINEL } from '@kobato/warmup/protocol'
import { existsSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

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

export const DEFAULT_IDLE_SIZE_LIMIT = 100 * 1024

export const WARMUP_MANIFEST_FILE_NAME = 'warmup-manifest.json'

export const ROUTE_WARMUP_VIRTUAL_ID = 'virtual:kobato-route-warmup'

export interface RouteWarmupTiering {
  tier1Routes: readonly string[]
  tier2Prefixes: readonly string[]
}

export interface RouteWarmupPluginOptions extends RouteWarmupTiering {
  excludedChunkPatterns: readonly string[]
  idleSizeLimit?: number
}

export function deriveTier2RouteIds(routeIds: readonly string[], tiering: RouteWarmupTiering): string[] {
  const tier1 = new Set<string>(tiering.tier1Routes)
  return routeIds.filter((id) => !tier1.has(id) && tiering.tier2Prefixes.some((prefix) => id.startsWith(prefix)))
}

function matchesAny(chunk: string, patterns: readonly RegExp[]): boolean {
  const name = chunk.split('/').pop() ?? chunk
  return patterns.some((p) => p.test(name))
}

function loadChunkSizes(clientAssetsDir: string, hrefs: Iterable<string>): Map<string, number> {
  const sizes = new Map<string, number>()
  for (const href of hrefs) {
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

function routeEntry(route: RouteManifestRoute, chunks: string[]): WarmupRouteEntry {
  return {
    id: route.id,
    parentId: route.parentId,
    path: route.path,
    index: route.index,
    chunks,
  }
}

interface ViteEnvironment {
  name?: unknown
}

function carriesEnvironment(value: unknown): value is { environment?: ViteEnvironment } {
  return typeof value === 'object' && value !== null && 'environment' in value
}

function environmentName(hookThis: unknown): string | undefined {
  if (carriesEnvironment(hookThis)) {
    const name = hookThis.environment?.name
    if (typeof name === 'string') {
      return name
    }
  }
  return undefined
}

function legacySsrFlag(options: unknown): boolean | undefined {
  if (typeof options === 'object' && options !== null && 'ssr' in options && typeof options.ssr === 'boolean') {
    return options.ssr
  }
  return undefined
}

const RESOLVED_VIRTUAL_ID = `\0${ROUTE_WARMUP_VIRTUAL_ID}`
const WARMUP_ENTRY = fileURLToPath(new URL('./idle-script-entry.ts', import.meta.url))
const SELF_SPECIFIER_PREFIX = '@kobato/warmup/'

function warmupSelfResolver(): Plugin {
  return {
    name: 'kobato-warmup-self-resolver',
    resolveId(id) {
      if (!id.startsWith(SELF_SPECIFIER_PREFIX)) {
        return null
      }
      return fileURLToPath(new URL(`./${id.slice(SELF_SPECIFIER_PREFIX.length)}.ts`, import.meta.url))
    },
  }
}

export function routeWarmupPlugin(options: RouteWarmupPluginOptions): Plugin {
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
          plugins: [warmupSelfResolver()],
          build: {
            write: false,
            minify: true,
            sourcemap: false,
            target: 'es2020',
            rolldownOptions: {
              input: WARMUP_ENTRY,
              output: { format: 'iife' },
            },
          },
        })

        const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) => ('output' in r ? r.output : []))
        for (const chunk of outputs) {
          if (chunk.type === 'chunk' && chunk.fileName.endsWith('.js')) {
            if (!chunk.code.includes(CHUNKS_SENTINEL)) {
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
        return `export const CHUNKS_SENTINEL = ${JSON.stringify(CHUNKS_SENTINEL)}\nexport default ""\n`
      }
      const code = await bundleWarmupScript()
      return `export const CHUNKS_SENTINEL = ${JSON.stringify(CHUNKS_SENTINEL)}\nexport default ${JSON.stringify(code)}\n`
    },

    writeBundle: {
      order: 'post',
      async handler(options, _bundle) {
        const envName = environmentName(this)
        if (envName === 'client') {
          return
        }
        if (envName === undefined && legacySsrFlag(options)) {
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

        const manifest = readClientManifest(clientAssetsDir)
        if (!manifest) {
          console.error('[route-warmup] React Router client manifest not found or unreadable in', clientAssetsDir)
          return
        }

        const routeIds = Object.keys(manifest.routes)
        if (routeIds.length === 0) {
          console.error('[route-warmup] parsed manifest has 0 routes — likely a parser regression')
          return
        }

        const tier1Chunks = [
          ...tiering.tier1Routes.flatMap((id) => collectManifestChunks(manifest, [id])),
          ...manifest.entry.imports,
        ]
        const tier2Ids = deriveTier2RouteIds(routeIds, tiering)
        const tier2Chunks = tier2Ids.flatMap((id) => collectManifestChunks(manifest, [id]))
        const chunkSizes = loadChunkSizes(clientAssetsDir, [...tier1Chunks, ...tier2Chunks])

        const filterTier = (chunks: readonly string[], isIdle: boolean, excludeAlreadyIn: ReadonlySet<string>) => {
          const result: string[] = []
          for (const chunk of chunks) {
            if (excludeAlreadyIn.has(chunk) || matchesAny(chunk, excludedPatterns)) {
              continue
            }
            if (isIdle && (chunkSizes.get(chunk) ?? 0) > idleSizeLimit) {
              continue
            }
            result.push(chunk)
          }
          return [...new Set(result)]
        }

        const tier1 = filterTier(tier1Chunks, false, new Set())
        const tier2 = filterTier(tier2Chunks, true, new Set(tier1))

        const entry = [...new Set([manifest.entry.module, ...manifest.entry.imports])].filter(
          (chunk) => !matchesAny(chunk, excludedPatterns),
        )
        const routes = Object.values(manifest.routes).map((route) =>
          routeEntry(route, collectManifestChunks(manifest, [route.id], excludedPatterns)),
        )

        const warmupManifest: WarmupManifest = {
          version: 2,
          entry,
          routes,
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
