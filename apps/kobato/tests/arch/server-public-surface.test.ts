import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path/posix'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = process.cwd()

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

function walk(root: string, out: string[]): void {
  if (!existsSync(root)) {
    return
  }
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const full = join(root, entry.name)
    if (entry.isDirectory()) {
      walk(full, out)
    } else if (entry.isFile() && /\.(?:ts|tsx|mts)$/.test(entry.name)) {
      out.push(full)
    }
  }
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

function importSpecifiers(source: string): string[] {
  const specifiers: string[] = []
  const specifierRe = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+|\bvi\.mock\(\s*)['"]([^'"]+)['"]/g
  for (const match of source.matchAll(specifierRe)) {
    specifiers.push(match[1]!)
  }
  return specifiers
}

function serverSpecifiers(source: string): string[] {
  return importSpecifiers(stripComments(source)).filter(
    (specifier) => specifier === '@kobato/server' || specifier.startsWith('@kobato/server/'),
  )
}

const scanned = CONSUMING_TREES.flatMap((tree) => {
  const files: string[] = []
  walk(join(REPO_ROOT, tree), files)
  return files.sort().map((file) => {
    const rel = file.slice(REPO_ROOT.length + 1)
    return importSpecifiers(stripComments(readFileSync(file, 'utf8'))).map((specifier) => ({ file: rel, specifier }))
  })
}).flat()

describe('server public surface', () => {
  it('non-server product trees import exactly the audited @kobato/server surface', () => {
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
    const entry = readFileSync(join(REPO_ROOT, KOBATO_ENTRY), 'utf8')
    expect(entry).toContain("from '@kobato/server/bootstrap/start-kobato'")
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
    const entryServerImports = scanned
      .filter(({ file }) => file.startsWith('apps/kobato/src/server') || file === KOBATO_ENTRY)
      .map(({ specifier }) => specifier)
      .filter((specifier) => specifier === '@kobato/server' || specifier.startsWith('@kobato/server/'))
    expect([...new Set(entryServerImports)].sort()).toEqual([...KOBATO_ENTRY_SERVER_SEAM].sort())
    expect([...new Set(entryImports)].sort()).not.toContain('@kobato/server/infra/config')

    const cli = readFileSync(join(REPO_ROOT, KOBATO_CLI), 'utf8')
    expect(cli).toContain("import('@/server')")
    expect(
      cli,
      'the CLI handles its flags before the server graph loads, so it never statically imports the server',
    ).not.toContain("from '@/server'")
    expect([...new Set(serverSpecifiers(cli))].sort()).toEqual([...KOBATO_CLI_SERVER_SEAM].sort())

    const appServerImports = scanned
      .filter(({ file }) => file.startsWith('apps/kobato/src/'))
      .map(({ specifier }) => specifier)
      .filter((specifier) => specifier === '@kobato/server' || specifier.startsWith('@kobato/server/'))
    expect(
      [...new Set(appServerImports)].sort(),
      'the app composes the backend through startKobato, mounts its workspace, and runs the kobato command through the distribution modules (ADR-0008 §14)',
    ).toEqual([...new Set([...KOBATO_ENTRY_SERVER_SEAM, ...KOBATO_CLI_SERVER_SEAM])].sort())
  })

  it('a domain repos tree is private to its domain', () => {
    const trees = [...CONSUMING_TREES, 'packages/server/src'] as const
    const offenders: string[] = []
    for (const tree of trees) {
      const files: string[] = []
      walk(join(REPO_ROOT, tree), files)
      for (const file of files.sort()) {
        const rel = file.slice(REPO_ROOT.length + 1)
        for (const specifier of importSpecifiers(stripComments(readFileSync(file, 'utf8')))) {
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
