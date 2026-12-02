import type { WarmupManifest } from '@kobato/warmup/warmup-manifest'

import { createWarmupManifestReader } from '@kobato/warmup/manifest-reader'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

let assetsDir: string

beforeEach(() => {
  assetsDir = mkdtempSync(join(tmpdir(), 'kobato-warmup-manifest-reader-'))
})

afterEach(() => {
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

function reader(): ReturnType<typeof createWarmupManifestReader> {
  return createWarmupManifestReader(() => assetsDir)
}

describe('the warmup-manifest reader', () => {
  it('reads the artifact the build leaves behind', () => {
    writeManifest(fixtureManifest())
    expect(reader().getWarmupManifest()).toEqual(fixtureManifest())
  })

  it('answers null without an artifact, with a malformed one, or with a retired shape', () => {
    expect(reader().getWarmupManifest()).toBeNull()

    writeManifest({ version: 1, tier1: [], tier2: [] })
    expect(reader().getWarmupManifest()).toBeNull()

    writeFileSync(join(assetsDir, 'warmup-manifest.json'), '{not json')
    expect(reader().getWarmupManifest()).toBeNull()
  })

  it('memoizes the artifact across reads', () => {
    writeManifest(fixtureManifest())
    const instance = reader()
    const first = instance.getWarmupManifest()
    expect(first).toEqual(fixtureManifest())

    writeFileSync(join(assetsDir, 'warmup-manifest.json'), '{not json')
    expect(instance.getWarmupManifest()).toBe(first)
  })

  it('collects the entry plus the matched routes chunks for a pathname', () => {
    writeManifest(fixtureManifest())
    const instance = reader()

    expect(instance.getCriticalChunksForPathname('/')).toEqual([
      '/assets/entry.js',
      '/assets/runtime.js',
      '/assets/root.js',
      '/assets/layout.js',
      '/assets/home.js',
    ])

    expect(instance.getCriticalChunksForPathname('/posts/hello')).toEqual([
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

    expect(reader().getCriticalChunksForPathname('/no/such/route')).toBeNull()
  })

  it('answers null without a manifest', () => {
    expect(reader().getCriticalChunksForPathname('/')).toBeNull()
  })
})
