// @vitest-environment node
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import {
  deriveTier2RouteIds,
  ROUTE_WARMUP_VIRTUAL_ID,
  routeWarmupPlugin,
  WARMUP_MANIFEST_FILE_NAME,
} from '@kobato/pack/vite/route-warmup'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CHUNKS_SENTINEL, WARMUP_GLOBAL_EXCLUDED_PATTERNS } from '@/route-warmup/route-warmup'
import { collectManifestChunks, isWarmupManifest, parseClientManifest } from '@/route-warmup/warmup-manifest'

const TIERING = { tier1Routes: ['root', 'routes/layout', 'routes/home'], tier2Prefixes: ['routes/'] }
const RESOLVED_VIRTUAL_ID = `\0${ROUTE_WARMUP_VIRTUAL_ID}`
const WARMUP_ENTRY = fileURLToPath(new URL('../../../src/route-warmup/idle-script.entry.ts', import.meta.url))
const VITE_CONFIG = fileURLToPath(new URL('../../../vite.config.ts', import.meta.url))
const COMPILED_SCRIPT_TYPES = fileURLToPath(new URL('../../../src/route-warmup/compiled-script.d.ts', import.meta.url))

let buildRoot: string
let assetsDir: string

beforeEach(() => {
  buildRoot = mkdtempSync(join(tmpdir(), 'kobato-sayaka-route-warmup-'))
  assetsDir = join(buildRoot, 'client', 'assets')
  mkdirSync(assetsDir, { recursive: true })
})

afterEach(() => {
  rmSync(buildRoot, { recursive: true, force: true })
})

function clientManifestContent(): string {
  const asset = (name: string) => `/assets/${name}.js`
  return `window.__reactRouterManifest=${JSON.stringify(
    {
      entry: { module: asset('entry'), imports: [asset('runtime')] },
      routes: {
        root: { id: 'root', module: asset('root'), imports: [] },
        'routes/layout': { id: 'routes/layout', module: asset('layout'), imports: [asset('layout-shared')] },
        'routes/home': {
          id: 'routes/home',
          module: asset('home'),
          imports: [asset('shared')],
          clientLoaderModule: asset('home-loader'),
        },
        'routes/archives': { id: 'routes/archives', module: asset('archives'), imports: [asset('shared')] },
        'routes/post/detail': {
          id: 'routes/post/detail',
          module: asset('post-detail'),
          imports: [asset('canvas-hl')],
        },
      },
    },
    null,
    2,
  )};\n`
}

function appOptions() {
  return {
    warmupEntry: WARMUP_ENTRY,
    chunksSentinel: CHUNKS_SENTINEL,
    excludedChunkPatterns: WARMUP_GLOBAL_EXCLUDED_PATTERNS,
    idleSizeLimit: 1024 * 1024,
    ...TIERING,
  }
}

interface WarmupHooks {
  config?(config: unknown, env: { command: 'serve' | 'build'; mode: string }): void
  load?(id: string): Promise<string | undefined>
}

async function writeBundleHandler(plugin: unknown): Promise<(this: unknown, ...args: unknown[]) => Promise<void>> {
  const writeBundle: unknown = unsafeCast<{ writeBundle: unknown }>(plugin).writeBundle
  const handler =
    typeof writeBundle === 'object' && writeBundle !== null
      ? unsafeCast<{ handler: unknown }>(writeBundle).handler
      : writeBundle
  if (typeof handler !== 'function') {
    throw new TypeError('routeWarmupPlugin exposes no writeBundle handler')
  }
  return unsafeCast<(this: unknown, ...args: unknown[]) => Promise<void>>(handler)
}

describe('the pack route-warmup plugin over sayaka own facts', () => {
  it('writes a manifest the server reader accepts, and both manifest readers agree on every route chunks', async () => {
    writeFileSync(join(assetsDir, 'manifest-abc.js'), clientManifestContent())
    for (const name of [
      'entry',
      'runtime',
      'root',
      'layout',
      'layout-shared',
      'home',
      'shared',
      'home-loader',
      'archives',
      'post-detail',
      'canvas-hl',
    ]) {
      writeFileSync(join(assetsDir, `${name}.js`), Buffer.alloc(1024, 1))
    }

    const handler = await writeBundleHandler(routeWarmupPlugin(appOptions()))
    const ctx = { environment: undefined, options: { dir: join(buildRoot, 'server') } }
    await Reflect.apply(handler, ctx, [ctx.options, {}])

    const manifestPath = join(assetsDir, WARMUP_MANIFEST_FILE_NAME)
    expect(existsSync(manifestPath)).toBe(true)
    const written: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(isWarmupManifest(written)).toBe(true)
    const warmup = unsafeCast<{ tier1: string[]; tier2: string[] }>(written)

    const manifest = parseClientManifest(clientManifestContent())
    expect(manifest).not.toBeNull()
    const serverExclude = WARMUP_GLOBAL_EXCLUDED_PATTERNS.map((pattern) => new RegExp(pattern))
    const serverTier1 = collectManifestChunks(manifest!, ['entry', ...TIERING.tier1Routes], serverExclude)
    const serverTier1Routes = collectManifestChunks(manifest!, TIERING.tier1Routes, serverExclude)
    const serverTier2 = collectManifestChunks(manifest!, deriveTier2RouteIds(manifest!, TIERING), serverExclude).filter(
      (chunk) => !warmup.tier1.includes(chunk),
    )

    for (const chunk of warmup.tier1) {
      expect(serverTier1, `plugin tier-1 chunk ${chunk} is unknown to the server reader`).toContain(chunk)
    }
    for (const chunk of serverTier1Routes) {
      expect(warmup.tier1, `server tier-1 chunk ${chunk} is missing from the plugin manifest`).toContain(chunk)
    }
    expect([...warmup.tier2].sort()).toEqual([...serverTier2].sort())
    expect([...warmup.tier1, ...warmup.tier2]).not.toContain('/assets/canvas-hl.js')
  })

  it('bundles the real idle-script entry and verifies the sentinel the app embeds', async () => {
    const hooks = unsafeCast<WarmupHooks>(routeWarmupPlugin(appOptions()))
    hooks.config?.({}, { command: 'build', mode: 'production' })
    const code = await hooks.load?.(RESOLVED_VIRTUAL_ID)
    expect(code).toContain(CHUNKS_SENTINEL)
  }, 60_000)

  it('shares its virtual module id with the app compiled-script declaration', () => {
    expect(ROUTE_WARMUP_VIRTUAL_ID).toBe('virtual:kobato-route-warmup')
    expect(readFileSync(COMPILED_SCRIPT_TYPES, 'utf8')).toContain(`module '${ROUTE_WARMUP_VIRTUAL_ID}'`)
  })

  it('is wired in vite.config.ts with the app own sentinel and excluded patterns', () => {
    const source = readFileSync(VITE_CONFIG, 'utf8')
    expect(source).toContain("from '@kobato/pack/vite/route-warmup'")
    expect(source).toContain('chunksSentinel: CHUNKS_SENTINEL')
    expect(source).toContain('excludedChunkPatterns: WARMUP_GLOBAL_EXCLUDED_PATTERNS')
  })
})
