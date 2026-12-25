import type { WarmupManifest } from '@kobato/warmup/warmup-manifest'
import type { Plugin } from 'vite'

// @vitest-environment node
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import {
  DEFAULT_IDLE_SIZE_LIMIT,
  deriveTier2RouteIds,
  ROUTE_WARMUP_VIRTUAL_ID,
  routeWarmupPlugin,
  type RouteWarmupPluginOptions,
} from '@kobato/warmup/plugin'
import { CHUNKS_SENTINEL, WARMUP_MANIFEST_FILE_NAME } from '@kobato/warmup/protocol'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const TIERING = { tier1Routes: ['root', 'routes/layout', 'routes/home'], tier2Prefixes: ['routes/'] }
const IDLE_SIZE_LIMIT = 4 * 1024
const RESOLVED_VIRTUAL_ID = `\0${ROUTE_WARMUP_VIRTUAL_ID}`

let buildRoot: string
let assetsDir: string

beforeEach(() => {
  buildRoot = mkdtempSync(join(tmpdir(), 'kobato-warmup-route-warmup-'))
  assetsDir = join(buildRoot, 'client', 'assets')
  mkdirSync(assetsDir, { recursive: true })
})

afterEach(() => {
  rmSync(buildRoot, { recursive: true, force: true })
})

function writeClientManifest(assetBase = '/assets/'): void {
  const asset = (name: string) => `${assetBase}${name}.js`
  const manifest = {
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
        module: asset('home'),
        imports: [asset('shared')],
        clientLoaderModule: asset('home-loader'),
      },
      'routes/archives': {
        id: 'routes/archives',
        parentId: 'routes/layout',
        module: asset('archives'),
        imports: [asset('shared')],
      },
      'routes/post/detail': {
        id: 'routes/post/detail',
        parentId: 'root',
        module: asset('post-detail'),
        imports: [asset('canvas-hl')],
      },
      'home-page': { id: 'home-page', module: asset('home'), imports: [] },
    },
  }
  writeFileSync(join(assetsDir, 'manifest-abc.js'), `window.__reactRouterManifest=${JSON.stringify(manifest)};\n`)
}

function pluginOptions(overrides: Partial<RouteWarmupPluginOptions> = {}): RouteWarmupPluginOptions {
  return {
    excludedChunkPatterns: ['^canvas-'],
    idleSizeLimit: IDLE_SIZE_LIMIT,
    ...TIERING,
    ...overrides,
  }
}

function manifestPath(): string {
  return join(assetsDir, WARMUP_MANIFEST_FILE_NAME)
}

function addChunk(name: string, size = 1024): void {
  writeFileSync(join(assetsDir, `${name}.js`), Buffer.alloc(size, 1))
}

function addFixtureChunks(): void {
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

interface PluginContext {
  environment: { name: string } | undefined
  options: { dir?: string; ssr?: boolean }
  writeFile(path: string, content: string): Promise<void>
}

function buildPluginContext(): { ctx: PluginContext } {
  const ctx: PluginContext = {
    environment: undefined,
    options: { dir: join(buildRoot, 'server') },
    writeFile: async () => undefined,
  }
  return { ctx }
}

interface WarmupHooks {
  config?(config: unknown, env: { command: 'serve' | 'build'; mode: string }): void
  resolveId?(id: string): string | undefined
  load?(id: string): Promise<string | undefined>
}

function hooksOf(plugin: Plugin): WarmupHooks {
  return testFixture<WarmupHooks>(plugin)
}

async function writeBundleHandler(plugin: Plugin): Promise<(this: unknown, ...args: unknown[]) => Promise<void>> {
  const writeBundle: unknown = testFixture<{ writeBundle: unknown }>(plugin).writeBundle
  const handler =
    typeof writeBundle === 'object' && writeBundle !== null
      ? testFixture<{ handler: unknown }>(writeBundle).handler
      : writeBundle
  if (typeof handler !== 'function') {
    throw new TypeError('routeWarmupPlugin exposes no writeBundle handler')
  }
  return testFixture<(this: unknown, ...args: unknown[]) => Promise<void>>(handler)
}

async function invokeWriteBundle(ctx: PluginContext, options?: Partial<RouteWarmupPluginOptions>): Promise<void> {
  const handler = await writeBundleHandler(routeWarmupPlugin(pluginOptions(options)))
  await Reflect.apply(handler, ctx, [ctx.options, {}])
}

function readWarmupManifest(): WarmupManifest {
  return testFixture<WarmupManifest>(JSON.parse(readFileSync(manifestPath(), 'utf8')))
}

function makePlugin(options?: Partial<RouteWarmupPluginOptions>): WarmupHooks {
  return hooksOf(routeWarmupPlugin(pluginOptions(options)))
}

describe('routeWarmupPlugin — virtual module hooks', () => {
  it('resolves only the warmup virtual id', () => {
    const plugin = makePlugin()
    expect(plugin.resolveId?.(ROUTE_WARMUP_VIRTUAL_ID)).toBe(RESOLVED_VIRTUAL_ID)
    expect(plugin.resolveId?.('./something.ts')).toBeUndefined()
  })

  it('emits an empty script and the sentinel export in dev (serve) without bundling', async () => {
    const plugin = makePlugin()
    plugin.config?.({}, { command: 'serve', mode: 'development' })
    await expect(plugin.load?.(RESOLVED_VIRTUAL_ID)).resolves.toBe(
      `export const CHUNKS_SENTINEL = ${JSON.stringify(CHUNKS_SENTINEL)}\nexport default ""\n`,
    )
  })

  it('ignores non-virtual ids in load', async () => {
    const plugin = makePlugin()
    await expect(plugin.load?.('/some/real/id.js')).resolves.toBeUndefined()
  })

  it('bundles its own idle-script entry on the build path and keeps the chunk sentinel', async () => {
    const plugin = makePlugin()
    plugin.config?.({}, { command: 'build', mode: 'production' })
    const code = await plugin.load?.(RESOLVED_VIRTUAL_ID)
    expect(code).toContain(`export const CHUNKS_SENTINEL = ${JSON.stringify(CHUNKS_SENTINEL)}`)
    expect(code).toContain(CHUNKS_SENTINEL)
    expect(code).toMatch(/\nexport default "/)
  }, 60_000)
})

describe('routeWarmupPlugin — writeBundle handler', () => {
  it('is a Vite plugin with the expected shape', () => {
    const plugin = routeWarmupPlugin(pluginOptions())
    expect(plugin.name).toBe('route-warmup')
    expect(plugin.enforce).toBe('post')
    expect(plugin.writeBundle).toBeDefined()
  })

  it('skips when there is no server outDir', async () => {
    writeClientManifest()
    const { ctx } = buildPluginContext()
    ctx.options = {}
    await invokeWriteBundle(ctx)
    expect(existsSync(manifestPath())).toBe(false)
  })

  it('skips when the client assets dir does not exist', async () => {
    rmSync(assetsDir, { recursive: true, force: true })
    const { ctx } = buildPluginContext()
    await invokeWriteBundle(ctx)
    expect(existsSync(manifestPath())).toBe(false)
  })

  it('skips when the React Router client manifest is missing or unreadable', async () => {
    addFixtureChunks()
    const { ctx } = buildPluginContext()
    await invokeWriteBundle(ctx)
    expect(existsSync(manifestPath())).toBe(false)

    writeFileSync(join(assetsDir, 'manifest-abc.js'), 'not-the-expected-prefix')
    await invokeWriteBundle(ctx)
    expect(existsSync(manifestPath())).toBe(false)
  })

  it('skips when the client manifest has 0 routes', async () => {
    addFixtureChunks()
    writeFileSync(
      join(assetsDir, 'manifest-abc.js'),
      'window.__reactRouterManifest={"entry":{"module":"/assets/entry.js","imports":[]},"routes":{}};\n',
    )
    const { ctx } = buildPluginContext()
    await invokeWriteBundle(ctx)
    expect(existsSync(manifestPath())).toBe(false)
  })

  it('writes a warmup-manifest.json v2 with tiers, the entry chunks, and the route tree', async () => {
    writeClientManifest()
    addFixtureChunks()

    const { ctx } = buildPluginContext()
    await invokeWriteBundle(ctx)

    const manifest = readWarmupManifest()
    expect(Object.keys(manifest).sort()).toEqual(['entry', 'routes', 'tier1', 'tier2', 'version'])
    expect(manifest.version).toBe(2)

    expect(manifest.entry).toEqual(['/assets/entry.js', '/assets/runtime.js'])

    expect(manifest.routes.map((route) => route.id)).toEqual([
      'root',
      'routes/layout',
      'routes/home',
      'routes/archives',
      'routes/post/detail',
      'home-page',
    ])
    const rootRoute = manifest.routes.find((route) => route.id === 'root')
    expect(rootRoute?.parentId).toBeUndefined()
    expect(rootRoute?.chunks).toEqual(['/assets/root.js'])

    const homeRoute = manifest.routes.find((route) => route.id === 'routes/home')
    expect(homeRoute?.parentId).toBe('routes/layout')
    expect(homeRoute?.chunks).toEqual(['/assets/home.js', '/assets/shared.js', '/assets/home-loader.js'])
    expect(manifest.routes.find((route) => route.id === 'routes/post/detail')?.chunks).toEqual([
      '/assets/post-detail.js',
    ])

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

    expect(manifest.tier2).toContain('/assets/archives.js')
    expect(manifest.tier2).toContain('/assets/post-detail.js')
    expect(manifest.tier2).not.toContain('/assets/shared.js')
    expect(manifest.tier2).not.toContain('/assets/home.js')

    for (const tier of ['tier1', 'tier2'] as const) {
      expect(manifest[tier]).not.toContain('/assets/canvas-hl.js')
    }
  })

  it('keys the idle cap on the hrefs the manifest carries: an oversized chunk under a base prefix is excluded', async () => {
    writeClientManifest('/admin/assets/')
    addFixtureChunks()
    addChunk('archives', IDLE_SIZE_LIMIT + 1)
    addChunk('layout-shared', IDLE_SIZE_LIMIT + 1)

    const { ctx } = buildPluginContext()
    await invokeWriteBundle(ctx)

    const manifest = readWarmupManifest()
    expect(manifest.tier2).toContain('/admin/assets/post-detail.js')
    expect(manifest.tier2).not.toContain('/admin/assets/archives.js')
    expect(manifest.tier1).toContain('/admin/assets/layout-shared.js')
  })

  it('falls back to the 100 KB default idle cap when none is given', async () => {
    writeClientManifest()
    addFixtureChunks()
    addChunk('archives', DEFAULT_IDLE_SIZE_LIMIT + 1)
    addChunk('post-detail', DEFAULT_IDLE_SIZE_LIMIT)

    const { ctx } = buildPluginContext()
    await invokeWriteBundle(ctx, { idleSizeLimit: undefined })

    const manifest = readWarmupManifest()
    expect(manifest.tier2).toContain('/assets/post-detail.js')
    expect(manifest.tier2).not.toContain('/assets/archives.js')
  })
})

describe('routeWarmupPlugin — environment guards', () => {
  it('skips when running under the client Vite environment', async () => {
    writeClientManifest()
    addFixtureChunks()
    const { ctx } = buildPluginContext()
    ctx.environment = { name: 'client' }

    await invokeWriteBundle(ctx)

    expect(existsSync(manifestPath())).toBe(false)
  })

  it('skips older Vite SSR builds (no environment API + options.ssr)', async () => {
    writeClientManifest()
    addFixtureChunks()
    const { ctx } = buildPluginContext()
    ctx.options.ssr = true

    await invokeWriteBundle(ctx)

    expect(existsSync(manifestPath())).toBe(false)
  })
})

describe('route-warmup tier derivation', () => {
  it('takes every prefixed id outside tier 1, skipping tier 1 and unprefixed ids', () => {
    expect(
      deriveTier2RouteIds(
        ['root', 'routes/layout', 'routes/home', 'routes/archives', 'routes/post/detail', 'home-page', 'branding-logo'],
        TIERING,
      ),
    ).toEqual(['routes/archives', 'routes/post/detail'])
  })

  it('honours the tiering it is given', () => {
    expect(
      deriveTier2RouteIds(['root', 'routes/public/home', 'routes/admin/dashboard', 'routes/editor/post/new'], {
        tier1Routes: ['root', 'routes/public/home'],
        tier2Prefixes: ['routes/admin/', 'routes/editor/'],
      }),
    ).toEqual(['routes/admin/dashboard', 'routes/editor/post/new'])
  })

  it('never places a tier-1 route in tier 2', () => {
    for (const id of TIERING.tier1Routes) {
      expect(deriveTier2RouteIds([id], TIERING), `tier-1 route "${id}" leaked into tier 2`).toEqual([])
    }
  })
})
