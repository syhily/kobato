import { expectLivePaths, readSource, walkFiles } from '@tests/arch/repo-files'
import { specifiersOf } from '@tests/arch/repo-imports'
import { describe, expect, it } from 'vitest'

const UI_ROOT = 'apps/kobato/src/ui/design'
const WORKSPACE_UI_ROOT = 'apps/kobato/src/ui'
const SDK_BROWSER_ROOT = 'packages/sdk/src/browser'
const SDK_DOCUMENT_ROOT = 'packages/sdk/src/document'
const APP_SOURCE_ROOT = 'apps/kobato/src'
const APP_SERVER_SIDE = ['apps/kobato/src/server.ts', 'apps/kobato/src/server', 'apps/kobato/src/cli.ts'] as const
const CLIENT_TREES = [
  'apps/kobato/src/routes',
  'apps/kobato/src/ui',
  'apps/kobato/src/lib',
  'apps/kobato/src/document',
  'apps/kobato/src/seo',
  'apps/kobato/src/root.tsx',
] as const

function offendersImporting(roots: string[], banned: readonly string[], skip?: (file: string) => boolean): string[] {
  const files = roots.flatMap((root) => walkFiles(root, { extensions: ['.ts', '.tsx'], missing: 'skip' }))
  const scanned = skip === undefined ? files : files.filter((file) => !skip(file))

  expect(scanned.length).toBeGreaterThan(0)

  const offenders: string[] = []
  for (const file of scanned.sort()) {
    for (const specifier of specifiersOf(file)) {
      if (banned.some((scope) => specifier === scope || specifier.startsWith(`${scope}/`))) {
        offenders.push(`${file}: ${specifier}`)
      }
    }
  }
  return offenders
}

function isServerSideModule(file: string): boolean {
  return APP_SERVER_SIDE.some((entry) => file === entry || file.startsWith(`${entry}/`))
}

describe('web direction', () => {
  it('keeps the design system below the product layer: no design module imports a workspace feature, a route, the app lib, or a backend package', () => {
    expectLivePaths([UI_ROOT], 'UI_ROOT')
    const offenders = walkFiles(UI_ROOT, { extensions: ['.ts', '.tsx'], missing: 'skip' }).flatMap((file) =>
      specifiersOf(file)
        .filter((specifier) => {
          if (specifier.startsWith('@/ui/design/')) {
            return false
          }
          return (
            (specifier.startsWith('@/') && !specifier.startsWith('@/ui/design/')) ||
            specifier.startsWith('@tests/') ||
            ['@kobato/server', '@kobato/db', '@kobato/fonts'].some(
              (scope) => specifier === scope || specifier.startsWith(`${scope}/`),
            )
          )
        })
        .map((specifier) => `${file}: ${specifier}`),
    )
    expect(
      offenders,
      'the design system imports @kobato/api, the contract floor included, and React Router — never a workspace feature, a route, the app lib, or a backend package',
    ).toEqual([])
  })

  it('keeps the kobato client tree off the backend: nothing under src but server.ts, server/, and cli.ts imports @kobato/server, @kobato/db, @/server, or the sayaka app', () => {
    expectLivePaths([...APP_SERVER_SIDE], 'APP_SERVER_SIDE')
    expectLivePaths([...CLIENT_TREES], 'CLIENT_TREES')
    expectLivePaths([APP_SOURCE_ROOT], 'APP_SOURCE_ROOT')
    const appSource = walkFiles(APP_SOURCE_ROOT, { extensions: ['.ts', '.tsx'], missing: 'skip' })
    const serverSide = appSource.filter(isServerSideModule)
    expect(serverSide.length, 'the server-side exception covers real modules').toBeGreaterThan(0)

    for (const tree of CLIENT_TREES) {
      const treeFiles = walkFiles(tree, { extensions: ['.ts', '.tsx'], missing: 'skip' })
      expect(treeFiles.length, `${tree} must hold scanned modules`).toBeGreaterThan(0)
      for (const file of treeFiles) {
        expect(appSource, `${tree} is scanned by the client-tree pin`).toContain(file)
      }
    }

    expect(
      offendersImporting([APP_SOURCE_ROOT], ['@kobato/server', '@kobato/db', '@/server'], isServerSideModule),
      'client code ships to the browser — reach the backend over @kobato/api only',
    ).toEqual([])
  })

  it('keeps route title/meta resolution in the app layer: no web package, workspace module, or api browser hook imports @kobato/api/floor/catalog/seo', () => {
    expectLivePaths([UI_ROOT, WORKSPACE_UI_ROOT, SDK_BROWSER_ROOT, SDK_DOCUMENT_ROOT], 'the seo-boundary scan roots')
    expect(
      offendersImporting(
        [UI_ROOT, WORKSPACE_UI_ROOT, SDK_BROWSER_ROOT, SDK_DOCUMENT_ROOT],
        ['@kobato/api/floor/catalog/seo'],
      ),
    ).toEqual([])
  })

  it('keeps root route data behind the document shell: no web package module or api browser hook reads useRouteLoaderData', () => {
    expectLivePaths([UI_ROOT, SDK_BROWSER_ROOT, SDK_DOCUMENT_ROOT], 'the document-shell scan roots')
    const offenders = [UI_ROOT, SDK_BROWSER_ROOT, SDK_DOCUMENT_ROOT]
      .flatMap((root) => walkFiles(root, { extensions: ['.ts', '.tsx'], missing: 'skip' }))
      .filter((file) => /\buseRouteLoaderData\b/.test(readSource(file)))
      .sort()

    expect(
      offenders,
      "a shared hook takes document facts from @/ui/design/lib/document-facts-context, and an api browser hook never reads a consumer's route data",
    ).toEqual([])
  })
})
