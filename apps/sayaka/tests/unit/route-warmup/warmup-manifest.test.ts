import { describe, expect, it } from 'vitest'

import type { WarmupManifest } from '@/route-warmup/warmup-manifest'

import { isWarmupManifest } from '@/route-warmup/warmup-manifest'

function writtenManifest(): WarmupManifest {
  return {
    version: 2,
    entry: ['/assets/entry.js', '/assets/runtime.js'],
    routes: [
      { id: 'root', chunks: ['/assets/root.js'] },
      { id: 'routes/layout', parentId: 'root', chunks: ['/assets/layout.js'] },
      { id: 'routes/home', parentId: 'routes/layout', index: true, path: undefined, chunks: ['/assets/home.js'] },
      { id: 'routes/archives', parentId: 'routes/layout', path: 'archives', chunks: ['/assets/archives.js'] },
    ],
    tier1: ['/assets/root.js', '/assets/home.js'],
    tier2: ['/assets/archives.js'],
  }
}

describe('warmup-manifest — isWarmupManifest', () => {
  it('accepts the shape the warmup tool writes', () => {
    expect(isWarmupManifest(writtenManifest())).toBe(true)
  })

  it('rejects non-record values', () => {
    expect(isWarmupManifest(null)).toBe(false)
    expect(isWarmupManifest('warmup-manifest')).toBe(false)
  })

  it('rejects the retired version-1 tier-only shape', () => {
    expect(isWarmupManifest({ version: 1, tier1: ['/assets/root.js'], tier2: [] })).toBe(false)
    expect(
      isWarmupManifest({
        version: 1,
        tier1: [],
        tier2_public: [],
        tier2_admin: [],
        tier2_editor: [],
        tier2_auth: [],
      }),
    ).toBe(false)
  })

  it('rejects a non-2 version', () => {
    expect(isWarmupManifest({ ...writtenManifest(), version: 3 })).toBe(false)
    expect(isWarmupManifest({ ...writtenManifest(), version: '2' })).toBe(false)
  })

  it('rejects a missing or non-string-array chunk field', () => {
    expect(isWarmupManifest({ ...writtenManifest(), tier1: undefined })).toBe(false)
    expect(isWarmupManifest({ ...writtenManifest(), tier2: '/assets/chunk.js' })).toBe(false)
    expect(isWarmupManifest({ ...writtenManifest(), entry: ['/ok', 42] })).toBe(false)
    expect(isWarmupManifest({ ...writtenManifest(), routes: [] })).toBe(true)
  })

  it('rejects a malformed route entry', () => {
    expect(isWarmupManifest({ ...writtenManifest(), routes: [{ chunks: [] }] })).toBe(false)
    expect(isWarmupManifest({ ...writtenManifest(), routes: [{ id: 'root' }] })).toBe(false)
    expect(isWarmupManifest({ ...writtenManifest(), routes: [{ id: 'root', chunks: '/assets/root.js' }] })).toBe(false)
    expect(isWarmupManifest({ ...writtenManifest(), routes: [{ id: 'root', parentId: 7, chunks: [] }] })).toBe(false)
    expect(isWarmupManifest({ ...writtenManifest(), routes: { root: { id: 'root', chunks: [] } } })).toBe(false)
  })
})
