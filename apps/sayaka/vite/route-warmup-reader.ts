import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { collectManifestChunks, parseClientManifest } from '../src/route-warmup/warmup-manifest'

export function readClientManifestIndex(assetsDir: string) {
  const file = readdirSync(assetsDir).find((name) => name.startsWith('manifest-') && name.endsWith('.js'))
  const manifest = file === undefined ? null : parseClientManifest(readFileSync(join(assetsDir, file), 'utf8'))
  if (!manifest) {
    return null
  }
  return {
    routeIds: Object.keys(manifest.routes),
    entryImports: manifest.entry.imports,
    chunksOf: (routeId: string) => collectManifestChunks(manifest, [routeId]),
  }
}
