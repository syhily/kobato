// @vitest-environment node
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { ROUTE_WARMUP_VIRTUAL_ID, routeWarmupPlugin, WARMUP_MANIFEST_FILE_NAME } from '@kobato/warmup/plugin'
import { CHUNKS_SENTINEL } from '@kobato/warmup/protocol'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { isWarmupManifest } from '@/route-warmup/warmup-manifest'
import { __setWarmupAssetsDirForTests, getCriticalChunksForPathname, getWarmupManifest } from '@/server/warmup-manifest'

const TIERING = { tier1Routes: ['root', 'routes/layout', 'routes/home'], tier2Prefixes: ['routes/'] }
const EXCLUDED_CHUNK_PATTERNS = ['^canvas-', '^ImageEditorCanvas-', '^qrcode', '^music-player-']
const RESOLVED_VIRTUAL_ID = `\0${ROUTE_WARMUP_VIRTUAL_ID}`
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
  __setWarmupAssetsDirForTests(null)
  rmSync(buildRoot, { recursive: true, force: true })
})

function writeClientManifest(): void {
  const asset = (name: string) => `/assets/${name}.js`
  writeFileSync(
    join(assetsDir, 'manifest-abc.js'),
    `window.__reactRouterManifest=${JSON.stringify(
      {
        entry: { module: asset('entry'), imports: [asset('runtime')] },
        routes: {
          root: { id: 'root', module: asset('root'), imports: [] },
          'routes/layout': {
            id: 'routes/layout',
            parentId: 'root',
            module: asset('layout'),
            imports: [asset('layout-shared')],
          },
          'routes/home': {
            id: 'routes/home',
            parentId: 'routes/layout',
            index: true,
            module: asset('home'),
            imports: [asset('shared')],
            clientLoaderModule: asset('home-loader'),
          },
          'routes/archives': {
            id: 'routes/archives',
            parentId: 'routes/layout',
            path: 'archives',
            module: asset('archives'),
            imports: [asset('shared')],
          },
          'routes/post/detail': {
            id: 'routes/post/detail',
            parentId: 'routes/layout',
            path: 'posts/:slug',
            module: asset('post-detail'),
            imports: [asset('canvas-hl')],
          },
        },
      },
      null,
      2,
    )};\n`,
  )
}

function addChunks(): void {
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
}

function appOptions() {
  return {
    excludedChunkPatterns: EXCLUDED_CHUNK_PATTERNS,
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

async function runPlugin(options: ReturnType<typeof appOptions> = appOptions()): Promise<void> {
  const handler = await writeBundleHandler(routeWarmupPlugin(options))
  const ctx = { environment: undefined, options: { dir: join(buildRoot, 'server') } }
  await Reflect.apply(handler, ctx, [ctx.options, {}])
}

function readWarmupManifest(): { version: number; tier1: string[]; tier2: string[] } {
  const parsed: unknown = JSON.parse(readFileSync(join(assetsDir, WARMUP_MANIFEST_FILE_NAME), 'utf8'))
  expect(isWarmupManifest(parsed)).toBe(true)
  return unsafeCast<{ version: number; tier1: string[]; tier2: string[] }>(parsed)
}

describe('the warmup tool over sayaka own facts', () => {
  it('writes a warmup manifest the server reader accepts, tiered over the client manifest', async () => {
    writeClientManifest()
    addChunks()

    await runPlugin()

    const manifestPath = join(assetsDir, WARMUP_MANIFEST_FILE_NAME)
    expect(existsSync(manifestPath)).toBe(true)
    const manifest = readWarmupManifest()
    expect(manifest.version).toBe(2)

    expect(manifest.tier1).toEqual(
      expect.arrayContaining([
        '/assets/root.js',
        '/assets/layout.js',
        '/assets/layout-shared.js',
        '/assets/home.js',
        '/assets/home-loader.js',
        '/assets/runtime.js',
        '/assets/shared.js',
      ]),
    )
    expect(manifest.tier1).not.toContain('/assets/entry.js')
    expect(manifest.tier2).toEqual(expect.arrayContaining(['/assets/archives.js', '/assets/post-detail.js']))
    expect(manifest.tier2).not.toContain('/assets/shared.js')
    expect(manifest.tier2).not.toContain('/assets/home.js')
    expect([...manifest.tier1, ...manifest.tier2]).not.toContain('/assets/canvas-hl.js')
  })

  it('writes the route tree the request-time critical-chunk reader matches against', async () => {
    writeClientManifest()
    addChunks()

    await runPlugin()
    __setWarmupAssetsDirForTests(assetsDir)

    const manifest = getWarmupManifest()
    expect(manifest?.routes.map((route) => route.id)).toEqual([
      'root',
      'routes/layout',
      'routes/home',
      'routes/archives',
      'routes/post/detail',
    ])

    expect(getCriticalChunksForPathname('/')).toEqual([
      '/assets/entry.js',
      '/assets/runtime.js',
      '/assets/root.js',
      '/assets/layout.js',
      '/assets/layout-shared.js',
      '/assets/home.js',
      '/assets/shared.js',
      '/assets/home-loader.js',
    ])

    expect(getCriticalChunksForPathname('/posts/hello')).toEqual([
      '/assets/entry.js',
      '/assets/runtime.js',
      '/assets/root.js',
      '/assets/layout.js',
      '/assets/layout-shared.js',
      '/assets/post-detail.js',
    ])

    expect(getCriticalChunksForPathname('/no/such/route')).toBeNull()
  })

  it('writes nothing when the React Router client manifest is missing', async () => {
    addChunks()

    await runPlugin()

    expect(existsSync(join(assetsDir, WARMUP_MANIFEST_FILE_NAME))).toBe(false)
  })

  it('bundles the real idle-script entry and exports the sentinel the app consumes', async () => {
    const hooks = unsafeCast<WarmupHooks>(routeWarmupPlugin(appOptions()))
    hooks.config?.({}, { command: 'build', mode: 'production' })
    const code = await hooks.load?.(RESOLVED_VIRTUAL_ID)
    expect(code).toContain(`export const CHUNKS_SENTINEL = ${JSON.stringify(CHUNKS_SENTINEL)}`)
    expect(code).toContain(CHUNKS_SENTINEL)
  }, 60_000)

  it('shares its virtual module id and sentinel export with the app compiled-script declaration', () => {
    expect(ROUTE_WARMUP_VIRTUAL_ID).toBe('virtual:kobato-route-warmup')
    const types = readFileSync(COMPILED_SCRIPT_TYPES, 'utf8')
    expect(types).toContain(`module '${ROUTE_WARMUP_VIRTUAL_ID}'`)
    expect(types).toContain('CHUNKS_SENTINEL')
  })

  it('is wired in vite.config.ts with the app tiers and excluded patterns', () => {
    const source = readFileSync(VITE_CONFIG, 'utf8')
    expect(source).toContain("from '@kobato/warmup/plugin'")
    expect(source).toContain('tier1Routes')
    expect(source).toContain('excludedChunkPatterns')
    expect(source).toContain("'^canvas-'")
  })
})
