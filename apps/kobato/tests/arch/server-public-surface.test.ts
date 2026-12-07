import { stripComments } from '@tests/arch/repo-comments'
import { expectLivePaths, readRaw, readSource, walkFiles } from '@tests/arch/repo-files'
import { importDeclarations, importSpecifiers, isHoistedImport } from '@tests/arch/repo-imports'
import { describe, expect, it } from 'vitest'

const CONSUMING_TREES = [
  'apps/kobato/src',
  'apps/inkling-demo/src',
  'packages/api/src',
  'packages/db/src',
  'apps/kobato/src/ui/design',
  'packages/inkling/src',
  'tools/test/src',
  'tools/pack/src',
] as const

const KOBATO_ENTRY_SERVER_SEAM: readonly string[] = [
  '@kobato/server/bootstrap/start-kobato',
  '@kobato/server/floor/settings/snapshot',
  '@kobato/server/http/middlewares/cache',
  '@kobato/server/infra/distribution/layout',
]

const KOBATO_CLI_SERVER_SEAM: readonly string[] = [
  '@kobato/server/infra/app-identity',
  '@kobato/server/infra/config',
  '@kobato/server/infra/config-arg',
  '@kobato/server/infra/distribution/doctor-report',
  '@kobato/server/infra/distribution/intl-probe',
  '@kobato/server/infra/distribution/layout',
  '@kobato/server/infra/distribution/native-require',
  '@kobato/server/infra/distribution/probes',
  '@kobato/server/infra/distribution/release-store',
  '@kobato/server/infra/distribution/self-update-gate',
  '@kobato/server/infra/distribution/worker-probe',
]

const TOOLING_SEAM: readonly string[] = [
  '@kobato/server/infra/distribution/native-bindings',
  '@kobato/server/infra/distribution/native-require',
  '@kobato/server/infra/distribution/tarball',
]

const SERVER_PUBLIC_SURFACE: readonly string[] = [
  '@kobato/server/bootstrap/start-kobato',
  '@kobato/server/floor/settings/telemetry/logs',
  '@kobato/server/floor/settings/telemetry/metrics',
  '@kobato/server/floor/settings/telemetry/pipeline',
  ...KOBATO_ENTRY_SERVER_SEAM,
  ...KOBATO_CLI_SERVER_SEAM,
  ...TOOLING_SEAM,
]

const KOBATO_ENTRY = 'apps/kobato/src/server.ts'
const KOBATO_CLI = 'apps/kobato/src/cli.ts'

function serverSpecifiers(source: string): string[] {
  return importSpecifiers(stripComments(source)).filter(
    (specifier) => specifier === '@kobato/server' || specifier.startsWith('@kobato/server/'),
  )
}

const scanned = CONSUMING_TREES.flatMap((tree) =>
  walkFiles(tree, { missing: 'skip' }).map((file) =>
    importSpecifiers(readSource(file)).map((specifier) => ({ file, specifier })),
  ),
).flat()

describe('server public surface', () => {
  it('non-server product trees import exactly the audited @kobato/server surface', () => {
    expectLivePaths([...CONSUMING_TREES], 'CONSUMING_TREES')
    const actual = new Map<string, string[]>()
    for (const { file, specifier } of scanned) {
      if (specifier === '@kobato/server' || specifier.startsWith('@kobato/server/')) {
        const sites = actual.get(specifier) ?? []
        sites.push(file)
        actual.set(specifier, sites)
      }
    }

    const allowed = new Set(SERVER_PUBLIC_SURFACE)
    const unexpected: string[] = []
    for (const [specifier, sites] of [...actual.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      if (!allowed.has(specifier)) {
        unexpected.push(...sites.map((site) => `${site}: ${specifier} — not on the audited server surface`))
      }
    }
    expect(unexpected, 'importing a server module outside SERVER_PUBLIC_SURFACE needs an audited seam first').toEqual(
      [],
    )

    const stale: string[] = []
    for (const specifier of SERVER_PUBLIC_SURFACE) {
      if (!actual.has(specifier)) {
        stale.push(`${specifier}: listed but no consuming site exists — drop the stale row`)
      }
    }
    expect(stale, 'the surface list must match reality exactly').toEqual([])
  })

  it('the kobato app boots through startKobato and reaches the server package only through the composition root, the release layout seam, and the server-side modules its workspace mount needs', () => {
    const entry = readRaw(KOBATO_ENTRY)
    expect(entry).toMatch(/await startKobato\(\{\s*listener:/)
    expect(entry).toContain("{ mode: 'bind' }")
    expect(entry).toContain("{ mode: 'host', server: getViteDevServer()?.httpServer ?? null }")
    expect(
      entry,
      'the dev host loads this graph through ssrLoadModule, whose compat runner has hmr: false — import.meta.hot is ' +
        'undefined here, so an accept() boundary is dead code and the run-once guards live in the dev-host state store',
    ).not.toContain('import.meta.hot')
    expect(entry).toMatch(/export default app\s*$/)
    expect(entry, 'the server entry carries no CLI dispatch — that is cli.ts').not.toContain('process.argv')

    const entryImports = serverSpecifiers(entry)
    expect(entryImports).toContain('@kobato/server/bootstrap/start-kobato')
    const entryServerImports = scanned
      .filter(({ file }) => file.startsWith('apps/kobato/src/server') || file === KOBATO_ENTRY)
      .map(({ specifier }) => specifier)
      .filter((specifier) => specifier === '@kobato/server' || specifier.startsWith('@kobato/server/'))
    expect([...new Set(entryServerImports)].sort()).toEqual([...KOBATO_ENTRY_SERVER_SEAM].sort())
    expect([...new Set(entryImports)].sort()).not.toContain('@kobato/server/infra/config')

    const cli = readRaw(KOBATO_CLI)
    const cliOccurrences = importDeclarations(readSource(KOBATO_CLI))
    expect(
      cliOccurrences.some(
        (occurrence) => occurrence.kind === 'dynamic' && occurrence.value && occurrence.specifier === '@/server',
      ),
    ).toBe(true)
    expect(
      cliOccurrences.some((occurrence) => isHoistedImport(occurrence) && occurrence.specifier === '@/server'),
      'the CLI handles its flags before the server graph loads, so it never statically imports the server',
    ).toBe(false)
    expect([...new Set(serverSpecifiers(cli))].sort()).toEqual([...KOBATO_CLI_SERVER_SEAM].sort())

    const appServerImports = scanned
      .filter(({ file }) => file.startsWith('apps/kobato/src/'))
      .map(({ specifier }) => specifier)
      .filter((specifier) => specifier === '@kobato/server' || specifier.startsWith('@kobato/server/'))
    expect(
      [...new Set(appServerImports)].sort(),
      'the app composes the backend through startKobato, mounts its workspace, and runs the kobato command through the distribution modules',
    ).toEqual([...new Set([...KOBATO_ENTRY_SERVER_SEAM, ...KOBATO_CLI_SERVER_SEAM])].sort())
  })

  it('a domain repos tree is private to its domain', () => {
    const trees = [...CONSUMING_TREES, 'packages/server/src'] as const
    expectLivePaths([...trees], 'the domain-repos scan trees')
    const offenders: string[] = []
    for (const tree of trees) {
      for (const rel of walkFiles(tree, { missing: 'skip' })) {
        for (const specifier of importSpecifiers(readSource(rel))) {
          const domain = /^@kobato\/server\/domains\/([a-z-]+)\/repos\//.exec(specifier)?.[1]
          if (domain !== undefined && !rel.startsWith(`packages/server/src/domains/${domain}/`)) {
            offenders.push(`${rel}: ${specifier} — repos are private to domains/${domain}`)
          }
        }
      }
    }
    expect(offenders, 'cross-domain consumers import the domain surface, never its repos').toEqual([])
  })
})
