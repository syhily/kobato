import { readFileSync } from 'node:fs'
import { join } from 'node:path/posix'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = process.cwd()

function read(file: string): string {
  return readFileSync(join(REPO_ROOT, file), 'utf8')
}

describe('route-warmup wiring', () => {
  it('mounts the warmup plugin in vite.config.ts with the app tiers and excluded patterns', () => {
    const source = read('apps/sayaka/vite.config.ts')
    expect(source).toContain("from '@kobato/warmup/plugin'")
    expect(source).toContain('tier1Routes')
    expect(source).toContain('excludedChunkPatterns')
    expect(source).toContain("'^canvas-'")
  })

  it('renders the shared run-time modules over the app-owned reader', () => {
    const root = read('apps/sayaka/src/root.tsx')
    expect(root).toContain("from '@kobato/warmup/RouteWarmupScript'")
    expect(root).toContain("from '@/server/warmup-manifest'")

    const reader = read('apps/sayaka/src/server/warmup-manifest.ts')
    expect(reader).toContain("from '@kobato/warmup/manifest-reader'")
    expect(reader).toContain("'..', '..', 'client', 'assets'")
  })
})
