import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { WarmupManifest } from '@/route-warmup/warmup-manifest'

import { __setWarmupAssetsDirForTests, getCriticalChunksForPathname, getWarmupManifest } from '@/server/warmup-manifest'

let assetsDir: string

beforeEach(() => {
  assetsDir = mkdtempSync(join(tmpdir(), 'kobato-sayaka-warmup-server-'))
})

afterEach(() => {
  __setWarmupAssetsDirForTests(null)
  rmSync(assetsDir, { recursive: true, force: true })
})

function fixtureManifest(): WarmupManifest {
  return {
    version: 2,
    entry: ['/assets/entry.js', '/assets/runtime.js'],
    routes: [
      { id: 'root', chunks: ['/assets/root.js'] },
      { id: 'routes/layout', parentId: 'root', chunks: ['/assets/layout.js'] },
      { id: 'routes/home', parentId: 'routes/layout', index: true, chunks: ['/assets/home.js'] },
      { id: 'routes/archives', parentId: 'routes/layout', path: 'archives', chunks: ['/assets/archives.js'] },
      {
        id: 'routes/post/detail',
        parentId: 'routes/layout',
        path: 'posts/:slug',
        chunks: ['/assets/post.js', '/assets/post-extra.js'],
      },
    ],
    tier1: ['/assets/entry.js', '/assets/runtime.js', '/assets/root.js', '/assets/layout.js', '/assets/home.js'],
    tier2: ['/assets/archives.js', '/assets/post.js'],
  }
}

function writeManifest(manifest: unknown): void {
  writeFileSync(join(assetsDir, 'warmup-manifest.json'), JSON.stringify(manifest))
}

describe('the server warmup-manifest reader', () => {
  it('reads the manifest the build leaves behind', () => {
    writeManifest(fixtureManifest())
    __setWarmupAssetsDirForTests(assetsDir)
    expect(getWarmupManifest()).toEqual(fixtureManifest())
  })

  it('answers null without a manifest, with a malformed one, or with a retired shape', () => {
    __setWarmupAssetsDirForTests(assetsDir)
    expect(getWarmupManifest()).toBeNull()

    writeManifest({ version: 1, tier1: [], tier2: [] })
    expect(getWarmupManifest()).toBeNull()

    writeFileSync(join(assetsDir, 'warmup-manifest.json'), '{not json')
    expect(getWarmupManifest()).toBeNull()
  })

  it('collects the entry plus the matched routes chunks for a pathname', () => {
    writeManifest(fixtureManifest())
    __setWarmupAssetsDirForTests(assetsDir)

    expect(getCriticalChunksForPathname('/')).toEqual([
      '/assets/entry.js',
      '/assets/runtime.js',
      '/assets/root.js',
      '/assets/layout.js',
      '/assets/home.js',
    ])

    expect(getCriticalChunksForPathname('/posts/hello')).toEqual([
      '/assets/entry.js',
      '/assets/runtime.js',
      '/assets/root.js',
      '/assets/layout.js',
      '/assets/post.js',
      '/assets/post-extra.js',
    ])
  })

  it('answers null for a pathname no route matches', () => {
    writeManifest(fixtureManifest())
    __setWarmupAssetsDirForTests(assetsDir)

    expect(getCriticalChunksForPathname('/no/such/route')).toBeNull()
  })

  it('answers null without a manifest', () => {
    __setWarmupAssetsDirForTests(assetsDir)
    expect(getCriticalChunksForPathname('/')).toBeNull()
  })
})
