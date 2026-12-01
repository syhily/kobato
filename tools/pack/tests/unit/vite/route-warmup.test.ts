import type { Plugin } from 'vite'

// @vitest-environment node
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import {
  collectManifestChunks,
  DEFAULT_IDLE_SIZE_LIMIT,
  deriveTier2RouteIds,
  parseClientManifest,
  ROUTE_WARMUP_VIRTUAL_ID,
  routeWarmupPlugin,
  WARMUP_MANIFEST_FILE_NAME,
  type RouteManifest,
  type RouteWarmupPluginOptions,
  type WarmupManifest,
} from '@kobato/pack/vite/route-warmup'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const SENTINEL = '__ROUTE_WARMUP_CHUNKS__'
const TIERING = { tier1Routes: ['root', 'routes/layout', 'routes/home'], tier2Prefixes: ['routes/'] }
const IDLE_SIZE_LIMIT = 4 * 1024
const RESOLVED_VIRTUAL_ID = `\0${ROUTE_WARMUP_VIRTUAL_ID}`

let buildRoot: string
let assetsDir: string
let warmupEntry: string

beforeEach(() => {
  buildRoot = mkdtempSync(join(tmpdir(), 'kobato-pack-route-warmup-'))
  assetsDir = join(buildRoot, 'client', 'assets')
  mkdirSync(assetsDir, { recursive: true })
  warmupEntry = join(buildRoot, 'idle-script.entry.ts')
  writeFileSync(warmupEntry, `const sentinel = ${JSON.stringify(SENTINEL)}\nconsole.log(sentinel)\n`)
})

afterEach(() => {
  rmSync(buildRoot, { recursive: true, force: true })
})

function pluginOptions(overrides: Partial<RouteWarmupPluginOptions> = {}): RouteWarmupPluginOptions {
  return {
    warmupEntry,
    chunksSentinel: SENTINEL,
    excludedChunkPatterns: ['^canvas-'],
    idleSizeLimit: IDLE_SIZE_LIMIT,
    ...TIERING,
    ...overrides,
  }
}

function buildManifest(prefix: string, assetBase = '/assets/'): string {
  const asset = (name: string) => `${assetBase}${name}.js`
  return `${prefix}${JSON.stringify(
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
        'home-page': { id: 'home-page', module: asset('home'), imports: [] },
      },
    },
    null,
    2,
  )};\n`
}

function manifestPath(): string {
  return join(assetsDir, WARMUP_MANIFEST_FILE_NAME)
}

function addChunk(name: string, size = 1024): void {
  writeFileSync(join(assetsDir, `${name}.js`), Buffer.alloc(size, 1))
}

function addManifestFile(content: string): void {
  writeFileSync(join(assetsDir, 'manifest-abc.js'), content)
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
  return unsafeCast<WarmupHooks>(plugin)
}

async function writeBundleHandler(plugin: Plugin): Promise<(this: unknown, ...args: unknown[]) => Promise<void>> {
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

async function invokeWriteBundle(ctx: PluginContext, options?: Partial<RouteWarmupPluginOptions>): Promise<void> {
  const handler = await writeBundleHandler(routeWarmupPlugin(pluginOptions(options)))
  await Reflect.apply(handler, ctx, [ctx.options, {}])
}

function readWarmupManifest(): WarmupManifest {
  return unsafeCast<WarmupManifest>(JSON.parse(readFileSync(manifestPath(), 'utf8')))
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

  it('emits an empty script in dev (serve) without bundling', async () => {
    const plugin = makePlugin()
    plugin.config?.({}, { command: 'serve', mode: 'development' })
    await expect(plugin.load?.(RESOLVED_VIRTUAL_ID)).resolves.toBe('export default ""\n')
  })

  it('ignores non-virtual ids in load', async () => {
    const plugin = makePlugin()
    await expect(plugin.load?.('/some/real/id.js')).resolves.toBeUndefined()
  })

  it('bundles the configured idle entry on the build path and keeps the chunk sentinel', async () => {
    const plugin = makePlugin()
    plugin.config?.({}, { command: 'build', mode: 'production' })
    const code = await plugin.load?.(RESOLVED_VIRTUAL_ID)
    expect(code).toContain(SENTINEL)
    expect(code).toMatch(/^export default "/)
  }, 60_000)

  it('fails loudly when the entry does not carry the sentinel the options name', async () => {
    const plugin = makePlugin({ chunksSentinel: '__A_SENTINEL_THE_ENTRY_NEVER_EMBEDS__' })
    plugin.config?.({}, { command: 'build', mode: 'production' })
    await expect(plugin.load?.(RESOLVED_VIRTUAL_ID)).rejects.toThrow(/missing the chunk sentinel/)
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
    const { ctx } = buildPluginContext()
    ctx.options = {}
    await invokeWriteBundle(ctx)
  })

  it('skips when the client assets dir does not exist', async () => {
    rmSync(assetsDir, { recursive: true, force: true })
    const { ctx } = buildPluginContext()
    await invokeWriteBundle(ctx)
    expect(existsSync(manifestPath())).toBe(false)
  })

  it('skips when no manifest file is found in the client assets dir', async () => {
    addChunk('entry', 100)

    const { ctx } = buildPluginContext()
    await invokeWriteBundle(ctx)

    expect(existsSync(manifestPath())).toBe(false)
  })

  it('skips when the manifest is present but malformed (no window prefix)', async () => {
    addManifestFile('not-the-expected-prefix')

    const { ctx } = buildPluginContext()
    await invokeWriteBundle(ctx)

    expect(existsSync(manifestPath())).toBe(false)
  })

  it('skips when the parsed manifest has 0 routes', async () => {
    addManifestFile(
      `window.__reactRouterManifest=${JSON.stringify({ entry: { module: '', imports: [] }, routes: {} })};`,
    )

    const { ctx } = buildPluginContext()
    await invokeWriteBundle(ctx)

    expect(existsSync(manifestPath())).toBe(false)
  })

  it('writes a warmup-manifest.json with a tier1 and one tier2 that tier, dedupe, and filter chunks', async () => {
    addManifestFile(buildManifest('window.__reactRouterManifest='))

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
      addChunk(name)
    }

    const { ctx } = buildPluginContext()
    await invokeWriteBundle(ctx)

    const manifest = readWarmupManifest()
    expect(Object.keys(manifest).sort()).toEqual(['tier1', 'tier2', 'version'])
    expect(manifest.version).toBe(1)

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
    addManifestFile(buildManifest('window.__reactRouterManifest=', '/admin/assets/'))

    for (const name of ['entry', 'runtime', 'root', 'layout', 'home', 'shared', 'home-loader', 'post-detail']) {
      addChunk(name)
    }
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
    addManifestFile(buildManifest('window.__reactRouterManifest='))
    for (const name of ['entry', 'runtime', 'root', 'layout', 'layout-shared', 'home', 'shared', 'home-loader']) {
      addChunk(name)
    }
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
    addManifestFile(buildManifest('window.__reactRouterManifest='))
    const { ctx } = buildPluginContext()
    ctx.environment = { name: 'client' }

    await invokeWriteBundle(ctx)

    expect(existsSync(manifestPath())).toBe(false)
  })

  it('skips older Vite SSR builds (no environment API + options.ssr)', async () => {
    addManifestFile(buildManifest('window.__reactRouterManifest='))
    const { ctx } = buildPluginContext()
    ctx.options.ssr = true

    await invokeWriteBundle(ctx)

    expect(existsSync(manifestPath())).toBe(false)
  })
})

describe('route-warmup tier derivation', () => {
  const manifestOf = (ids: string[]): RouteManifest => ({
    entry: { module: '/assets/entry.js', imports: [] },
    routes: Object.fromEntries(ids.map((id) => [id, { id, module: `/assets/${id}.js`, imports: [] }])),
  })

  it('takes every prefixed id outside tier 1, skipping tier 1 and unprefixed ids', () => {
    const manifest = manifestOf([
      'root',
      'routes/layout',
      'routes/home',
      'routes/archives',
      'routes/post/detail',
      'home-page',
      'branding-logo',
    ])
    expect(deriveTier2RouteIds(manifest, TIERING)).toEqual(['routes/archives', 'routes/post/detail'])
  })

  it('honours the tiering it is given', () => {
    const manifest = manifestOf(['root', 'routes/public/home', 'routes/admin/dashboard', 'routes/editor/post/new'])
    expect(
      deriveTier2RouteIds(manifest, {
        tier1Routes: ['root', 'routes/public/home'],
        tier2Prefixes: ['routes/admin/', 'routes/editor/'],
      }),
    ).toEqual(['routes/admin/dashboard', 'routes/editor/post/new'])
  })

  it('never places a tier-1 route in tier 2', () => {
    for (const id of TIERING.tier1Routes) {
      expect(deriveTier2RouteIds(manifestOf([id]), TIERING), `tier-1 route "${id}" leaked into tier 2`).toEqual([])
    }
  })
})

describe('route-warmup client manifest reader', () => {
  const manifest: RouteManifest = {
    entry: { module: '/assets/entry.js', imports: ['/assets/runtime.js'] },
    routes: {
      home: {
        id: 'home',
        module: '/assets/home.js',
        imports: ['/assets/shared.js', '/assets/canvas-hl.js'],
        clientLoaderModule: '/assets/home-loader.js',
        hydrateFallbackModule: '/assets/home-fallback.js',
      },
      bare: { id: 'bare', module: '/assets/bare.js', imports: [] },
    },
  }

  it('parses the window-assigned manifest and tolerates the trailing semicolon', () => {
    const content = `window.__reactRouterManifest=${JSON.stringify(manifest)};`
    expect(parseClientManifest(content)).toEqual(manifest)
  })

  it('rejects content without the window prefix, invalid JSON, and malformed routes', () => {
    expect(parseClientManifest(JSON.stringify(manifest))).toBeNull()
    expect(parseClientManifest('window.__reactRouterManifest={')).toBeNull()
    expect(
      parseClientManifest(
        `window.__reactRouterManifest=${JSON.stringify({ entry: { module: '', imports: [] }, routes: { x: { id: 'x' } } })};`,
      ),
    ).toBeNull()
  })

  it('collects the entry, every route module with its imports and split modules, and skips unknown ids', () => {
    expect(collectManifestChunks(manifest, ['entry', 'home', 'bare', 'missing'])).toEqual([
      '/assets/entry.js',
      '/assets/runtime.js',
      '/assets/home.js',
      '/assets/shared.js',
      '/assets/canvas-hl.js',
      '/assets/home-loader.js',
      '/assets/home-fallback.js',
      '/assets/bare.js',
    ])
  })

  it('excludes by the chunk file name, extension included', () => {
    expect(collectManifestChunks(manifest, ['entry', 'home'], [/^canvas-/])).not.toContain('/assets/canvas-hl.js')
    expect(collectManifestChunks(manifest, ['entry', 'home'], [/^runtime\.js$/])).not.toContain('/assets/runtime.js')
    expect(collectManifestChunks(manifest, ['entry', 'home'], [/^home$/])).toContain('/assets/home.js')
  })
})
