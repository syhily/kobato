// @vitest-environment node
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import {
  collectManifestChunks,
  parseClientManifest,
  readClientManifest,
  type RouteManifest,
} from '@kobato/warmup/client-manifest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const PREFIX = 'window.__reactRouterManifest='

let assetsDir: string

beforeEach(() => {
  assetsDir = mkdtempSync(join(tmpdir(), 'kobato-warmup-client-manifest-'))
})

afterEach(() => {
  rmSync(assetsDir, { recursive: true, force: true })
})

function makeManifest(): RouteManifest {
  return {
    entry: { module: '/assets/entry.js', imports: ['/assets/runtime.js'] },
    routes: {
      root: {
        id: 'root',
        module: '/assets/root.js',
        imports: ['/assets/runtime.js', '/assets/root-shared.js'],
        clientLoaderModule: '/assets/root-loader.js',
      },
      'routes/public/home': {
        id: 'routes/public/home',
        parentId: 'root',
        index: true,
        module: '/assets/home.js',
        imports: ['/assets/shared.js'],
        clientActionModule: '/assets/home-action.js',
        clientLoaderModule: '/assets/home-loader.js',
        clientMiddlewareModule: '/assets/home-middleware.js',
        hydrateFallbackModule: '/assets/home-fallback.js',
      },
    },
  }
}

function serializeManifest(manifest: unknown): string {
  return `${PREFIX}${JSON.stringify(manifest)};\n`
}

describe('client-manifest — parseClientManifest', () => {
  it('strips the window.__reactRouterManifest= prefix and trailing semicolon', () => {
    const manifest = makeManifest()
    expect(parseClientManifest(serializeManifest(manifest))).toEqual(manifest)
  })

  it('round-trips a well-formed manifest without a trailing semicolon', () => {
    const manifest = makeManifest()
    expect(parseClientManifest(`${PREFIX}${JSON.stringify(manifest)}`)).toEqual(manifest)
  })

  it('returns null for a wrong prefix', () => {
    expect(parseClientManifest('not-the-expected-prefix')).toBeNull()
  })

  it('returns null for malformed JSON', () => {
    expect(parseClientManifest(`${PREFIX}{not json};`)).toBeNull()
  })

  it('returns null when a route is missing its id', () => {
    const manifest = makeManifest()
    const routes = testFixture<Record<string, Record<string, unknown>>>(JSON.parse(JSON.stringify(manifest.routes)))
    delete routes.root.id
    expect(parseClientManifest(serializeManifest({ ...manifest, routes }))).toBeNull()
  })

  it('returns null when the entry shape is invalid', () => {
    expect(parseClientManifest(serializeManifest({ entry: {}, routes: {} }))).toBeNull()
  })
})

describe('client-manifest — collectManifestChunks', () => {
  it("resolves 'entry' to the manifest entry (module + imports)", () => {
    expect(collectManifestChunks(makeManifest(), ['entry'])).toEqual(['/assets/entry.js', '/assets/runtime.js'])
  })

  it("resolves 'root' through the generic route path WITH client* extras", () => {
    expect(collectManifestChunks(makeManifest(), ['root'])).toEqual([
      '/assets/root.js',
      '/assets/runtime.js',
      '/assets/root-shared.js',
      '/assets/root-loader.js',
    ])
  })

  it('collects module, imports, and all four extras for ordinary routes', () => {
    expect(collectManifestChunks(makeManifest(), ['routes/public/home'])).toEqual([
      '/assets/home.js',
      '/assets/shared.js',
      '/assets/home-action.js',
      '/assets/home-loader.js',
      '/assets/home-middleware.js',
      '/assets/home-fallback.js',
    ])
  })

  it('skips unknown ids', () => {
    expect(collectManifestChunks(makeManifest(), ['routes/does/not/exist', 'entry'])).toEqual([
      '/assets/entry.js',
      '/assets/runtime.js',
    ])
  })

  it('dedupes chunks in insertion order', () => {
    expect(collectManifestChunks(makeManifest(), ['entry', 'root'])).toEqual([
      '/assets/entry.js',
      '/assets/runtime.js',
      '/assets/root.js',
      '/assets/root-shared.js',
      '/assets/root-loader.js',
    ])
  })

  it('applies exclusion patterns against the chunk basename only', () => {
    const manifest = makeManifest()
    manifest.routes.root.imports.push('/assets/canvas-hl.js')
    expect(collectManifestChunks(manifest, ['root'], [/^canvas-/])).toEqual([
      '/assets/root.js',
      '/assets/runtime.js',
      '/assets/root-shared.js',
      '/assets/root-loader.js',
    ])
    expect(collectManifestChunks(makeManifest(), ['entry'], [/^assets/])).toEqual([
      '/assets/entry.js',
      '/assets/runtime.js',
    ])
  })
})

describe('client-manifest — readClientManifest', () => {
  it('answers the parsed manifest behind a manifest-*.js file', () => {
    writeFileSync(join(assetsDir, 'manifest-abc.js'), serializeManifest(makeManifest()))
    expect(readClientManifest(assetsDir)).toEqual(makeManifest())
  })

  it('answers null without a manifest file or with an unreadable one', () => {
    expect(readClientManifest(assetsDir)).toBeNull()
    writeFileSync(join(assetsDir, 'manifest-abc.js'), 'not-the-expected-prefix')
    expect(readClientManifest(assetsDir)).toBeNull()
  })

  it('answers null when the directory does not exist', () => {
    expect(readClientManifest(join(assetsDir, 'missing'))).toBeNull()
  })
})
