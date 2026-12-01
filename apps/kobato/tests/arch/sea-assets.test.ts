import {
  SEA_CLIENT_ASSET_PREFIX,
  SEA_DRIZZLE_ASSET_PREFIX,
  SEA_MANIFEST_KEY,
  SEA_NATIVE_ASSET_PREFIX,
  SEA_NATIVE_FONTS_ADDON_KEY,
  SEA_NATIVE_META_LIBVIPS_PACKAGE_KEY,
  SEA_NATIVE_META_LIBVIPS_VERSIONS_KEY,
  SEA_NATIVE_META_SHARP_PACKAGE_KEY,
  SEA_NATIVE_META_SHARP_VERSIONS_KEY,
  SEA_NATIVE_SHARP_ADDON_KEY,
  SEA_NATIVE_SKIA_ADDON_KEY,
  SEA_NATIVE_SKIA_ICU_KEY,
  SEA_OBSERVABILITY_ASSET_PREFIX,
  SEA_OBSERVABILITY_DASHBOARD_PREFIX,
  SEA_OBSERVABILITY_RUM_PRIVACY_VRL_KEY,
  SEA_PROCESS_WORKER_BUNDLE_KEY,
  SEA_SAYAKA_CLIENT_ASSET_PREFIX,
  SEA_SMOKE_WORKER_BUNDLE_KEY,
} from '@kobato/server/infra/sea/sea-assets'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const BASE_MODULE = 'packages/server/src/infra/sea/sea-assets.ts'

const PARTIES: { file: string; names: string[]; forbiddenLiterals: string[] }[] = [
  {
    file: 'tools/pack/src/sea/assets.ts',
    names: [
      'SEA_MANIFEST_KEY',
      'SEA_PROCESS_WORKER_BUNDLE_KEY',
      'SEA_SMOKE_WORKER_BUNDLE_KEY',
      'SEA_CLIENT_ASSET_PREFIX',
      'SEA_DRIZZLE_ASSET_PREFIX',
      'SEA_NATIVE_ASSET_PREFIX',
      'SEA_NATIVE_SHARP_ADDON_KEY',
      'SEA_NATIVE_SKIA_ADDON_KEY',
      'SEA_NATIVE_SKIA_ICU_KEY',
      'SEA_NATIVE_FONTS_ADDON_KEY',
      'SEA_NATIVE_META_LIBVIPS_VERSIONS_KEY',
      'SEA_NATIVE_META_LIBVIPS_PACKAGE_KEY',
      'SEA_NATIVE_META_SHARP_PACKAGE_KEY',
      'SEA_NATIVE_META_SHARP_VERSIONS_KEY',
      'SEA_OBSERVABILITY_ASSET_PREFIX',
    ],
    forbiddenLiterals: [
      `'manifest.json'`,
      `'server/server.mjs'`,
      `'worker/process-worker.mjs'`,
      `'worker/smoke-worker.mjs'`,
      `'natives/sharp.node'`,
      `'natives/skia.node'`,
      `'natives/icudtl.dat'`,
      `'natives/fonts.node'`,
      `'natives-meta/`,
      `'observability/`,
    ],
  },
  {
    file: 'packages/server/src/infra/sea/sea.ts',
    names: ['SEA_MANIFEST_KEY', 'SEA_NATIVE_ASSET_PREFIX'],
    forbiddenLiterals: [`'manifest.json'`, `'natives/'`],
  },
  {
    file: 'packages/server/src/infra/sea/sea-natives.ts',
    names: ['SEA_MANIFEST_KEY', 'SEA_NATIVE_ASSET_PREFIX'],
    forbiddenLiterals: [`'manifest.json'`, `'natives/'`],
  },
  {
    file: 'packages/server/src/infra/sea/sea-cli.ts',
    names: [
      'SEA_SMOKE_WORKER_BUNDLE_KEY',
      'SEA_MANIFEST_KEY',
      'SEA_CLIENT_ASSET_PREFIX',
      'SEA_DRIZZLE_ASSET_PREFIX',
      'SEA_NATIVE_ASSET_PREFIX',
    ],
    forbiddenLiterals: [`'worker/smoke-worker.mjs'`, `'manifest.json'`, `'client/'`, `'drizzle/'`, `'natives/'`],
  },
  {
    file: 'packages/server/src/infra/sea/native-require.ts',
    names: [
      'SEA_NATIVE_ASSET_PREFIX',
      'SEA_NATIVE_SHARP_ADDON_KEY',
      'SEA_NATIVE_SKIA_ADDON_KEY',
      'SEA_NATIVE_FONTS_ADDON_KEY',
      'SEA_NATIVE_META_LIBVIPS_VERSIONS_KEY',
      'SEA_NATIVE_META_LIBVIPS_PACKAGE_KEY',
      'SEA_NATIVE_META_SHARP_PACKAGE_KEY',
      'SEA_NATIVE_META_SHARP_VERSIONS_KEY',
    ],
    forbiddenLiterals: [
      `'natives/'`,
      `'natives/sharp.node'`,
      `'natives/skia.node'`,
      `'natives/fonts.node'`,
      `'natives-meta/libvips-versions.json'`,
      `'natives-meta/libvips-package.json'`,
      `'natives-meta/sharp-platform-package.json'`,
      `'natives-meta/sharp-platform-versions.json'`,
    ],
  },
  {
    file: 'packages/server/src/infra/image/process-pool.ts',
    names: ['SEA_PROCESS_WORKER_BUNDLE_KEY'],
    forbiddenLiterals: [`'worker/process-worker.mjs'`],
  },
  {
    file: 'packages/server/src/infra/db/paths.ts',
    names: ['SEA_DRIZZLE_ASSET_PREFIX'],
    forbiddenLiterals: [`'drizzle/'`],
  },
  {
    file: 'packages/server/src/domains/observability/assets.ts',
    names: [
      'SEA_OBSERVABILITY_DASHBOARD_PREFIX',
      'SEA_OBSERVABILITY_RUM_PRIVACY_VRL_KEY',
      'OBSERVABILITY_DASHBOARD_FILES',
    ],
    forbiddenLiterals: [`'observability/`, `'observability/dashboards/`, `'observability/rum-privacy.vrl'`],
  },
  {
    file: 'apps/kobato/src/server/client-assets-root.ts',
    names: ['SEA_CLIENT_ASSET_PREFIX'],
    forbiddenLiterals: [`'client/'`],
  },
]

function readSource(path: string): string {
  return readFileSync(path, 'utf-8')
}

describe('contract: SEA embedded-asset keys', () => {
  it('pins the key and prefix values in the shared module', () => {
    expect(SEA_MANIFEST_KEY).toBe('manifest.json')
    expect(SEA_PROCESS_WORKER_BUNDLE_KEY).toBe('worker/process-worker.mjs')
    expect(SEA_SMOKE_WORKER_BUNDLE_KEY).toBe('worker/smoke-worker.mjs')
    expect(SEA_CLIENT_ASSET_PREFIX).toBe('client/')
    expect(SEA_SAYAKA_CLIENT_ASSET_PREFIX).toBe('sayaka-client/')
    expect(SEA_DRIZZLE_ASSET_PREFIX).toBe('drizzle/')
    expect(SEA_NATIVE_ASSET_PREFIX).toBe('natives/')
    expect(SEA_NATIVE_SHARP_ADDON_KEY).toBe('natives/sharp.node')
    expect(SEA_NATIVE_SKIA_ADDON_KEY).toBe('natives/skia.node')
    expect(SEA_NATIVE_SKIA_ICU_KEY).toBe('natives/icudtl.dat')
    expect(SEA_NATIVE_FONTS_ADDON_KEY).toBe('natives/fonts.node')
    expect(SEA_NATIVE_META_LIBVIPS_VERSIONS_KEY).toBe('natives-meta/libvips-versions.json')
    expect(SEA_NATIVE_META_LIBVIPS_PACKAGE_KEY).toBe('natives-meta/libvips-package.json')
    expect(SEA_NATIVE_META_SHARP_PACKAGE_KEY).toBe('natives-meta/sharp-platform-package.json')
    expect(SEA_NATIVE_META_SHARP_VERSIONS_KEY).toBe('natives-meta/sharp-platform-versions.json')
    expect(SEA_OBSERVABILITY_ASSET_PREFIX).toBe('observability/')
    expect(SEA_OBSERVABILITY_RUM_PRIVACY_VRL_KEY).toBe('observability/rum-privacy.vrl')
    expect(SEA_OBSERVABILITY_DASHBOARD_PREFIX).toBe('observability/dashboards/')
  })

  it('writer and readers all import their keys from the shared module', () => {
    for (const { file, names } of PARTIES) {
      const source = readSource(file)
      expect(source, `${file} must import from the server's SEA assets module`).toContain('infra/sea/sea-assets')
      for (const name of names) {
        expect(source, `${file} must reference ${name}`).toContain(name)
      }
    }
  })

  it('no writer or reader hardcodes a quoted asset key', () => {
    for (const { file, forbiddenLiterals } of PARTIES) {
      const source = readSource(file)
      for (const literal of forbiddenLiterals) {
        expect(source, `${file} must not hardcode ${literal} (owned by ${BASE_MODULE})`).not.toContain(literal)
      }
    }
  })

  it('reads raw observability assets through the VFS/disk helper, never the packed blob channel', () => {
    const source = readSource('packages/server/src/domains/observability/assets.ts')
    expect(source).toContain('readAssetTextOrDisk')
    expect(source).not.toContain('getEmbeddedAsset')
    expect(source).not.toContain("from '@kobato/server/infra/sea/sea'")
  })

  it('sea-natives no longer defines the manifest keys locally', () => {
    const source = readSource('packages/server/src/infra/sea/sea-natives.ts')
    expect(source).not.toMatch(/(?:export\s+)?const\s+SEA_MANIFEST_KEY\s*=/)
    expect(source).not.toMatch(/(?:export\s+)?const\s+SEA_SMOKE_WORKER_BUNDLE_KEY\s*=/)
    expect(source).not.toMatch(/(?:export\s+)?const\s+NATIVE_ASSET_PREFIX\s*=/)
    expect(source).toMatch(/import\s*\{[^}]*SEA_MANIFEST_KEY[^}]*\}\s*from\s*'@kobato\/server\/infra\/sea\/sea-assets'/)
  })

  it('sayaka reads its client prefix from its own module, and the value is the one kobato writes', () => {
    const source = readSource('apps/sayaka/src/server/sea-assets.ts')
    expect(source).toContain(`= '${SEA_SAYAKA_CLIENT_ASSET_PREFIX}'`)
    for (const reader of ['apps/sayaka/src/server/hono/node.ts', 'apps/sayaka/src/server/warmup-manifest.ts']) {
      expect(readSource(reader), `${reader} imports the prefix, never a literal`).toContain(
        ['from ', "'@/server/", "sea-assets'"].join(''),
      )
      expect(readSource(reader)).not.toContain(`'${SEA_SAYAKA_CLIENT_ASSET_PREFIX}'`)
    }
  })

  it('pins the asset codec union in the shared module', () => {
    const source = readSource(BASE_MODULE)
    expect(source).toMatch(/export type SeaAssetCodec = 'zstd' \| 'none'/)
  })

  it('writer and readers source the asset codec from the shared module', () => {
    for (const file of [
      'tools/pack/src/sea/assets.ts',
      'packages/server/src/infra/sea/sea.ts',
      'packages/server/src/infra/sea/sea-natives.ts',
    ]) {
      const source = readSource(file)
      expect(source, `${file} must reference SeaAssetCodec`).toContain('SeaAssetCodec')
      expect(source, `${file} must import SeaAssetCodec from the server's SEA assets module`).toMatch(
        /import\s*\{[^}]*type SeaAssetCodec[^}]*\}\s*from\s*'@kobato\/server\/infra\/sea\/sea-assets'/,
      )
    }
  })
})
