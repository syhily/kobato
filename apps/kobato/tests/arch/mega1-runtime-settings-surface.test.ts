import { walkFiles } from '@tests/arch/repo-files'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Whitelist of physical cross-boundary symbols that MUST remain Symbol.for:
// - infra/dev-host-state.ts: the ONE singleton registry + dev-host marker/state slots (owner of runtimeSingleton)
// - infra/distribution/native-require.ts: native addon module loading hook shared across module loaders
// - Vite dev-server host interop (apps & tools/pack Vite plugin sharing one handle across plugin and app host)
// - sayaka OpenObserve RUM (window-level cross-script state read externally by tools/pack smoke probes via Symbol.for)
const SYMBOL_FOR_ALLOWED_FILES = new Set([
  'packages/server/src/infra/dev-host-state.ts',
  'packages/server/src/infra/distribution/native-require.ts',
  'apps/kobato/src/server/dev-server-ref.ts',
  'apps/sayaka/src/server/hono/dev-server-ref.ts',
  'tools/pack/src/vite/hono-dev-host.ts',
  'apps/sayaka/src/rum/openobserve-rum.ts',
  // Playwright page.evaluate probe reading the window-level RUM contract symbol:
  'tools/pack/src/trace/smoke.ts',
])

const KOBAITO_SYMBOL = /Symbol\.for\(\s*['"]kobato/
const GLOBAL_SLOT_CALL = /\bglobalSlot\s*\(/
const RAW_SETTINGS_GETTER_CALL = /\bgetBlogSettings(?:Bundle|Snapshot)Sync\s*\(/

function serverInfraSources(): { path: string; source: string }[] {
  return walkFiles('packages/server/src/infra', { extensions: ['.ts'], missing: 'skip' }).map((path) => ({
    path,
    source: readFileSync(path, 'utf8'),
  }))
}

describe('Mega-1 runtime state ownership and settings reader source surface', () => {
  it('restricts Symbol.for(kobato...) slots to dev-host-state and the explicitly registered interop whitelist', () => {
    const roots = [
      'packages/api/src',
      'packages/db/src',
      'packages/document/src',
      'packages/inkling/src',
      'packages/sdk/src',
      'packages/server/src',
      'packages/warmup/src',
      'apps/kobato/src',
      'apps/sayaka/src',
      'apps/inkling-demo/src',
      'tools/pack/src',
      'tools/test/src',
    ]
    const scanned = roots.flatMap((dir) => walkFiles(dir, { extensions: ['.ts', '.tsx'], missing: 'skip' }))
    const offenders: string[] = []
    for (const file of scanned) {
      if (SYMBOL_FOR_ALLOWED_FILES.has(file)) {
        continue
      }
      if (KOBAITO_SYMBOL.test(readFileSync(file, 'utf8'))) {
        offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
    expect(KOBAITO_SYMBOL.test("Symbol.for('kobato.foo')")).toBe(true)
    expect(KOBAITO_SYMBOL.test("Symbol('kobato.foo')")).toBe(false)
  })

  it('keeps retired globalSlot(...) wrapper completely removed from src trees', () => {
    expect(readFileSync('packages/server/src/infra/global-slot.ts', 'utf8')).not.toMatch(/export function globalSlot/)
    const offenders = ['packages/server/src', 'apps/kobato/src', 'apps/sayaka/src'].flatMap((dir) =>
      walkFiles(dir, { extensions: ['.ts', '.tsx'], missing: 'skip' }).filter((file) =>
        GLOBAL_SLOT_CALL.test(readFileSync(file, 'utf8')),
      ),
    )
    expect(offenders).toEqual([])
    expect(GLOBAL_SLOT_CALL.test('const x = globalSlot(Symbol.for("x"), create, guard)')).toBe(true)
    expect(GLOBAL_SLOT_CALL.test('runtimeSingleton("key", create, guard)')).toBe(false)
  })

  it('eliminates scattered getBlogSettingsBundleSync/getBlogSettingsSnapshotSync calls inside infra (only settings-holder owns them)', () => {
    const offenders = serverInfraSources()
      .filter(({ path }) => path !== 'packages/server/src/infra/settings-holder.ts')
      .filter(({ source }) => RAW_SETTINGS_GETTER_CALL.test(source))
      .map(({ path }) => path)
    expect(offenders).toEqual([])
    expect(RAW_SETTINGS_GETTER_CALL.test('const b = getBlogSettingsBundleSync()')).toBe(true)
    expect(RAW_SETTINGS_GETTER_CALL.test('const b = getSettingsReader().bundle()')).toBe(false)
  })

  it('keeps s3-migration mutable state out of domain top-level globals and routes geoip through coherent geoipRuntime', () => {
    const s3Domain = readFileSync('packages/server/src/domains/media/storage/s3-migration.ts', 'utf8')
    expect(s3Domain).toContain('s3MigrationRuntime()')
    expect(s3Domain).not.toContain('globalSlot')
    expect(s3Domain).not.toContain('Symbol.for(')

    const geoPaths = readFileSync('packages/server/src/domains/analytics/geoip/paths.ts', 'utf8')
    const geoLookup = readFileSync('packages/server/src/domains/analytics/geoip/lookup.ts', 'utf8')
    expect(geoPaths).toContain('geoip/runtime')
    expect(geoLookup).toContain('geoipRuntime()')
    expect(geoPaths).not.toContain('globalSlot')
    expect(geoLookup).not.toContain('globalSlot')
  })
})
