import type { WarmupManifest } from '@kobato/warmup/warmup-manifest'

import { createWarmupManifestReader } from '@kobato/warmup/manifest-reader'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

let testAssetsDir: string | null = null

function resolveAssetsRoot(): string {
  return testAssetsDir ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'client', 'assets')
}

let reader = createWarmupManifestReader(resolveAssetsRoot)

export function __setWarmupAssetsDirForTests(dir: string | null): void {
  testAssetsDir = dir
  reader = createWarmupManifestReader(resolveAssetsRoot)
}

export function getWarmupManifest(): WarmupManifest | null {
  if (import.meta.env.DEV && testAssetsDir === null) {
    return null
  }
  return reader.getWarmupManifest()
}

export function getCriticalChunksForPathname(pathname: string): string[] | null {
  if (import.meta.env.DEV && testAssetsDir === null) {
    return null
  }
  return reader.getCriticalChunksForPathname(pathname)
}
