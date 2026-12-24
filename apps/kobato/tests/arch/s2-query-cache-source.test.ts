import { expectLivePaths, readRaw, readSource, walkFiles } from '@tests/arch/repo-files'
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const SAVED_SOURCE_PATTERN = /\bsavedSource\b|setSavedSource/
const OUTLET_SETTINGS_PATTERN = /SettingsOutletContext/

function offendersMatching(files: readonly string[], pattern: RegExp): string[] {
  return files.filter((file) => pattern.test(readSource(file)))
}

function routeFilesUnder(dir: string): string[] {
  return walkFiles(dir, { extensions: ['.tsx', '.ts'], missing: 'skip' }).filter(
    (file) => file.endsWith('.tsx') && !file.endsWith('routes.ts'),
  )
}

function hasDataLoader(source: string): boolean {
  return /export\s+(?:async\s+function|const)\s+clientLoader\b/.test(source)
}

describe('S2 admin settings query-cache and role guard boundaries', () => {
  it('keeps guard-loader.ts deleted with a positive probe check', () => {
    expect(existsSync('apps/kobato/src/lib/guard-loader.ts')).toBe(false)
    const files = routeFilesUnder('apps/kobato/src/routes')
    expectLivePaths(files, 'route files')
    expect(offendersMatching(files, /\bguardLoader\b|guard-loader/)).toEqual([])
  })

  it('detects savedSource local cache copies with a positive probe', () => {
    expect(SAVED_SOURCE_PATTERN.test('const [savedSource, setSavedSource] = useState(null)')).toBe(true)
    expect(SAVED_SOURCE_PATTERN.test('const source = useAdminSettingsSection(section)')).toBe(false)
  })

  it('keeps useSettingsCard free of savedSource local state and reads display from source', () => {
    const card = readSource('apps/kobato/src/ui/settings/shell/use-settings-card.tsx')
    expect(SAVED_SOURCE_PATTERN.test(card)).toBe(false)
    expect(card).toContain('display: source')
  })

  it('keeps settings workspace on query cache and layout free of Outlet context data passing', () => {
    expect(offendersMatching(['apps/kobato/src/routes/admin/settings/layout.tsx'], OUTLET_SETTINGS_PATTERN)).toEqual([])
    expect(offendersMatching(['apps/kobato/src/routes/admin/settings/index.tsx'], OUTLET_SETTINGS_PATTERN)).toEqual([])
    const layout = readRaw('apps/kobato/src/routes/admin/settings/layout.tsx')
    expect(layout).not.toContain('clientLoader')
    expect(layout).not.toContain('<Outlet context=')

    const mutation = readRaw('apps/kobato/src/ui/settings/use-settings-mutation.ts')
    expect(mutation).toContain('queryClient.setQueryData')
    expect(mutation).toContain('applySectionUpdateToBootstrap')
  })

  it('keeps root-bootstrap free of a module-level inFlight Promise slot', () => {
    const source = readSource('apps/kobato/src/lib/root-bootstrap.ts')
    expect(source).not.toMatch(/\binFlight\b/)
    expect(source).toContain('queryClient')
  })

  it('requires admin and editor layouts to guard via RouteRoleBoundary with declared handle.minRole', () => {
    for (const layout of ['apps/kobato/src/routes/admin/layout.tsx', 'apps/kobato/src/routes/editor/layout.tsx']) {
      const source = readSource(layout)
      expect(source).toContain('<RouteRoleBoundary')
      expect(source).toMatch(/handle:\s*RouteHandle\s*=\s*\{[^}]*minRole:/)
    }
  })

  it('requires every admin/editor route without a data clientLoader to declare handle.minRole', () => {
    const files = [
      ...routeFilesUnder('apps/kobato/src/routes/admin'),
      ...routeFilesUnder('apps/kobato/src/routes/editor'),
    ]
    const pureUiMissingHandle = files
      .filter((file) => !file.endsWith('/layout.tsx'))
      .filter((file) => {
        const source = readSource(file)
        return !hasDataLoader(source) && !/handle:\s*RouteHandle\s*=\s*\{[^}]*minRole:/.test(source)
      })
    expect(pureUiMissingHandle).toEqual([])

    const dataLoadersWithoutGuard = files
      .filter((file) => !file.endsWith('/layout.tsx'))
      .filter((file) => {
        const source = readSource(file)
        return hasDataLoader(source) && !source.includes('requireRoleFromBootstrap')
      })
    expect(dataLoadersWithoutGuard).toEqual([])
  })

  it('detects missing guard and savedSource in synthetic samples (positive probes)', () => {
    expect(hasDataLoader('export async function clientLoader() { return null }')).toBe(true)
    expect(hasDataLoader('export default function View() {}')).toBe(false)
    expect(
      /handle:\s*RouteHandle\s*=\s*\{[^}]*minRole:/.test('export const handle: RouteHandle = { postFonts: true }'),
    ).toBe(false)
  })
})
