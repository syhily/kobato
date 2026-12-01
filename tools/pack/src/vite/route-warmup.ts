import type { Plugin } from 'vite'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { existsSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { build } from 'vite'

export interface WarmupManifest {
  version: number
  tier1: string[]
  tier2: string[]
}

export interface RouteWarmupClientManifest {
  routeIds: readonly string[]
  entryImports: readonly string[]
  chunksOf: (routeId: string) => readonly string[]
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
  readClientManifest: (clientAssetsDir: string) => RouteWarmupClientManifest | null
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

const RESOLVED_VIRTUAL_ID = `\0${ROUTE_WARMUP_VIRTUAL_ID}`

export function routeWarmupPlugin(options: RouteWarmupPluginOptions): Plugin {
  const { warmupEntry, chunksSentinel, readClientManifest } = options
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

        const manifest = readClientManifest(clientAssetsDir)
        if (!manifest) {
          console.error('[route-warmup] React Router client manifest not found or unreadable in', clientAssetsDir)
          return
        }

        if (manifest.routeIds.length === 0) {
          console.error('[route-warmup] parsed manifest has 0 routes — likely a parser regression')
          return
        }

        const tier1Chunks = [...tiering.tier1Routes.flatMap((id) => manifest.chunksOf(id)), ...manifest.entryImports]
        const tier2Ids = deriveTier2RouteIds(manifest.routeIds, tiering)
        const tier2Chunks = tier2Ids.flatMap((id) => manifest.chunksOf(id))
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
