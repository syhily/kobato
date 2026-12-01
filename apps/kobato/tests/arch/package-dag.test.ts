import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { REPO_PACKAGES } from '@tests/arch/workspace-packages'
import {
  ASSET_SPECIFIER,
  isWorkspaceSpecifier,
  resolveWorkspaceSpecifier,
  resolveWorkspaceSpecifierForNode,
} from '@tests/arch/workspace-specifier'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, relative, sep } from 'node:path'
import { dirname as posixDirname, normalize as posixNormalize } from 'node:path/posix'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = process.cwd()

const APP_DIRS = ['apps/kobato', 'apps/sayaka', 'apps/inkling-demo'] as const

const APP_TEST_DIRS = ['apps/kobato/tests', 'apps/sayaka/tests'] as const

const CONFIG_FILE = /(?:^|\/)(?:vite(?:\.[a-z]+)?|vitest|playwright)\.config\.ts$/

type ExportTarget = string | readonly ExportTarget[] | { readonly [condition: string]: ExportTarget }

const NODE_LOADED_PACKAGES = new Set(['@kobato/test', '@kobato/pack', '@kobato/base', '@kobato/api'])

function packageExports(dir: string): Record<string, ExportTarget> {
  return (
    unsafeCast<{ exports?: Record<string, ExportTarget> }>(
      JSON.parse(readFileSync(`${REPO_ROOT}/${dir}/package.json`, 'utf8')),
    ).exports ?? {}
  )
}

function conditional(dir: string): { types: string[]; default: string } {
  return { types: [`${dir}/*.ts`, `${dir}/*.tsx`], default: `${dir}/*` }
}

const IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  '.worktrees',
  '.cache',
  '.turbo',
  'coverage',
  'build',
  'dist',
  '.next',
  '.react-router',
  '.source',
  '.vite',
  '.vite-hooks',
  '.idea',
  '.history',
  'tmp',
])

const BASE_TREES = [
  ['src', 'packages/base/src'],
  ['tests', 'packages/base/tests'],
] as const
const BASE_DIRECTORIES = ['auth', 'distribution', 'lexical', 'sanitize', 'utils'] as const
const BASE_DIRECTORY_TARGETS: Record<string, readonly string[]> = {
  i18n: [],
  utils: ['i18n'],
  auth: ['i18n'],
  distribution: [],
  sanitize: [],
  lexical: ['utils'],
  settings: ['i18n', ...BASE_DIRECTORIES],
  catalog: ['settings', 'i18n', ...BASE_DIRECTORIES],
}
const TESTS_FIXTURE_DIRECTORY_TARGETS: Record<string, readonly string[]> = {
  utils: ['i18n', 'settings'],
}

const INTERNAL_SCOPES = REPO_PACKAGES.map((pkg) => pkg.name)

const PACK_INTERNAL_SCOPES = INTERNAL_SCOPES.filter((scope) => scope !== 'sayaka')

const ALLOWED_DECLARED_INTERNAL_DEPS: Record<string, readonly string[]> = {
  '@kobato/inkling': ['@kobato/api', '@kobato/base', '@kobato/test'],

  '@kobato/base': ['@kobato/api', '@kobato/test'],

  '@kobato/api': ['@kobato/test'],
  '@kobato/sdk': ['@kobato/api', '@kobato/test'],
  '@kobato/db': ['@kobato/api', '@kobato/inkling', '@kobato/test', '@kobato/base'],

  '@kobato/server': ['@kobato/api', '@kobato/db', '@kobato/inkling', '@kobato/test', '@kobato/base'],
  '@kobato/ui': ['@kobato/api', '@kobato/base', '@kobato/inkling', '@kobato/test'],

  '@kobato/test': [],

  kobato: INTERNAL_SCOPES,
  sayaka: ['@kobato/api', '@kobato/base', '@kobato/sdk', '@kobato/inkling', '@kobato/pack', '@kobato/test'],
  '@kobato/pack': PACK_INTERNAL_SCOPES,
  '@kobato/inkling-demo': INTERNAL_SCOPES,
  '@kobato/fonts': ['@kobato/api', '@kobato/test'],
}

const SRC_TARGETS: Record<string, readonly string[]> = {
  '@kobato/inkling': ['@kobato/inkling', '@kobato/api', '@kobato/base'],
  '@kobato/inkling-demo': ['@kobato/inkling-demo', '@kobato/inkling', '@kobato/ui', '@kobato/api'],
  '@kobato/base': ['@kobato/base', '@kobato/api'],

  '@kobato/api': ['@kobato/api'],
  '@kobato/sdk': ['@kobato/sdk', '@kobato/api'],
  '@kobato/db': ['@kobato/db', '@kobato/api', '@kobato/inkling', '@kobato/base'],
  '@kobato/server': ['@kobato/server', '@kobato/api', '@kobato/db', '@kobato/inkling', '@kobato/base'],
  '@kobato/ui': ['@kobato/ui', '@kobato/api', '@kobato/base', '@kobato/inkling'],

  '@kobato/test': ['@kobato/test'],
  kobato: ['kobato', '@kobato/api', '@kobato/base', '@kobato/inkling', '@kobato/server', '@kobato/ui'],
  sayaka: ['sayaka', '@kobato/api', '@kobato/base', '@kobato/sdk', '@kobato/inkling'],

  '@kobato/pack': PACK_INTERNAL_SCOPES,
  '@kobato/fonts': ['@kobato/fonts', '@kobato/api'],
}

const SRC_IMPORT_EXCEPTIONS: readonly { file: string; specifier: string }[] = []

const RELATIVE_ESCAPE_EXCEPTIONS = new Set([
  'tools/pack/src/sea/server-entry.ts:../../../../apps/kobato/build/server/index.js',
  'tools/pack/src/sea/sayaka-entry.ts:./sayaka-sea-cli',
  'tools/pack/src/sea/sayaka-entry.ts:../../../../apps/sayaka/build/server/index.js',

  'tools/pack/src/sea/vfs-capabilities.ts:./lib/greet.mjs',
])

const RELATIVE_IMPORT_FILE_EXCEPTIONS = new Set([
  'apps/kobato/tests/arch/client-bundle.test.ts',
  'apps/kobato/tests/arch/comment-closure.test.ts',
  'apps/kobato/tests/arch/module-cycles.test.ts',
  'packages/inkling/tests/unit/nodes/card-layering-imports.test.ts',
  'packages/inkling/tests/unit/utils/utils-import-guard.test.ts',
  'packages/ui/tests/unit/contract/dark-variant.test.ts',
])

function resolveInternalScope(specifier: string): string | undefined {
  return INTERNAL_SCOPES.find((scope) => specifier === scope || specifier.startsWith(`${scope}/`))
}

function isAllowedRelativeImport(file: string, specifier: string): boolean {
  if (specifier.startsWith('./+types/')) {
    return true
  }
  return RELATIVE_IMPORT_FILE_EXCEPTIONS.has(file) || RELATIVE_ESCAPE_EXCEPTIONS.has(`${file}:${specifier}`)
}
function collectTsconfigs(dir: string, out: string[]): void {
  if (!existsSync(dir)) {
    return
  }
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) {
      continue
    }
    const full = `${dir}/${entry.name}`
    if (entry.isDirectory()) {
      collectTsconfigs(full, out)
    } else if (/^tsconfig(?:\..+)?\.json$/.test(entry.name)) {
      out.push(full)
    }
  }
}

function walk(root: string, out: string[]): void {
  if (!existsSync(root)) {
    return
  }
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) {
      continue
    }
    const full = `${root}/${entry.name}`
    if (entry.isDirectory()) {
      walk(full, out)
    } else if (entry.isFile() && /\.(?:ts|tsx|mts)$/.test(entry.name)) {
      out.push(full)
    }
  }
}

function sourceFiles(...roots: string[]): string[] {
  const files: string[] = []
  for (const root of roots) {
    walk(root, files)
  }
  return files.sort()
}

function stylesheetFiles(...roots: string[]): string[] {
  const files: string[] = []
  const visit = (dir: string): void => {
    if (!existsSync(dir)) {
      return
    }
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (IGNORE_DIRS.has(entry.name)) {
        continue
      }
      const full = `${dir}/${entry.name}`
      if (entry.isDirectory()) {
        visit(full)
      } else if (entry.isFile() && entry.name.endsWith('.css')) {
        files.push(full)
      }
    }
  }
  for (const root of roots) {
    visit(root)
  }
  return files.sort()
}

function cssImportSpecifiers(source: string): string[] {
  const specifiers: string[] = []
  for (const match of source.matchAll(/@import\s+['"]([^'"]+)['"]/g)) {
    specifiers.push(match[1]!)
  }
  return specifiers
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

function importSpecifiers(source: string): string[] {
  const specifiers: string[] = []
  const specifierRe = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+|\bvi\.mock\(\s*)['"]([^'"]+)['"]/g
  for (const match of source.matchAll(specifierRe)) {
    specifiers.push(match[1])
  }
  return specifiers
}

function readSource(file: string): string {
  return stripComments(readFileSync(`${REPO_ROOT}/${file}`, 'utf8'))
}

function isTypeOnlyImport(source: string, specifier: string): boolean {
  const escaped = specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`import\\s+type\\s+[\\s\\S]{0,400}?from\\s+['"]${escaped}['"]`).test(source)
}

function packageDirOf(file: string): string | null {
  return REPO_PACKAGES.find((pkg) => file === pkg.dir || file.startsWith(`${pkg.dir}/`))?.dir ?? null
}

const DEPENDENCY_KINDS = ['dependencies', 'devDependencies', 'optionalDependencies'] as const

type DependencyKinds = Record<(typeof DEPENDENCY_KINDS)[number], Record<string, string> | undefined>

function readManifest(pkgName: string): DependencyKinds {
  const dir = REPO_PACKAGES.find((pkg) => pkg.name === pkgName)!.dir
  return unsafeCast<DependencyKinds>(JSON.parse(readFileSync(`${REPO_ROOT}/${dir}/package.json`, 'utf8')))
}

function declaredInternalDeps(pkgName: string): string[] {
  const manifest = readManifest(pkgName)
  const declared = new Set<string>()
  for (const kind of DEPENDENCY_KINDS) {
    for (const dep of Object.keys(manifest[kind] ?? {})) {
      declared.add(dep)
    }
  }
  return [...declared].filter((dep) => dep.startsWith('@kobato/') || INTERNAL_SCOPES.includes(dep))
}

function workspaceEdges(pkgName: string): string[] {
  const edges = new Set<string>()
  for (const kind of DEPENDENCY_KINDS) {
    for (const dep of Object.keys(readManifest(pkgName)[kind] ?? {})) {
      if (dep !== pkgName && INTERNAL_SCOPES.includes(dep)) {
        edges.add(dep)
      }
    }
  }
  return [...edges].sort()
}

const DRIVER_FILES = sourceFiles('tools/pack/src/instance').filter(
  (file) => !file.startsWith('tools/pack/src/instance/browser/'),
)
const DRIVER_BROWSER_SPECIFIER = /^@kobato\/pack\/instance\/browser\//

function workspaceTargetsOf(file: string): Array<readonly [string, string | undefined]> {
  return importSpecifiers(readSource(file)).map((specifier) => [
    specifier,
    INTERNAL_SCOPES.find((scope) => specifier === scope || specifier.startsWith(`${scope}/`)),
  ])
}

function canonicalCycle(loop: string[]): string[] {
  const start = loop.indexOf([...loop].sort()[0]!)
  const rotated = loop.slice(start).concat(loop.slice(0, start))
  rotated.push(rotated[0]!)
  return rotated
}

function workspaceDependencyCycles(): string[][] {
  const state = new Map<string, 'visiting' | 'done'>()
  const cycles: string[][] = []
  const visit = (pkg: string, path: string[]): void => {
    const current = state.get(pkg)
    if (current === 'visiting') {
      cycles.push(canonicalCycle(path.slice(path.indexOf(pkg))))
      return
    }
    if (current === 'done') {
      return
    }
    state.set(pkg, 'visiting')
    const deeper = path.concat(pkg)
    for (const dep of workspaceEdges(pkg)) {
      visit(dep, deeper)
    }
    state.set(pkg, 'done')
  }
  for (const pkg of REPO_PACKAGES) {
    visit(pkg.name, [])
  }
  return cycles
}

describe('package DAG', () => {
  it('the workspace dependency graph has no cycle', () => {
    const cycles = workspaceDependencyCycles()
    expect(
      cycles,
      `workspace dependency cycles (${DEPENDENCY_KINDS.join(', ')} edges together):\n${cycles.map((cycle) => cycle.join(' -> ')).join('\n')}`,
    ).toEqual([])
  })

  it('every package declares only DAG-allowed @kobato/* dependencies', () => {
    const offenders: string[] = []
    for (const pkg of REPO_PACKAGES) {
      const allowed = ALLOWED_DECLARED_INTERNAL_DEPS[pkg.name]!
      for (const dep of declaredInternalDeps(pkg.name)) {
        if (dep === pkg.name) {
          offenders.push(`${pkg.dir}/package.json declares itself`)
        } else if (!allowed.includes(dep)) {
          offenders.push(`${pkg.dir}/package.json declares ${dep}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('workspace links match each package’s actual source, test, and config imports', () => {
    const missing: string[] = []
    const unused: string[] = []

    for (const pkg of REPO_PACKAGES) {
      const declared = new Set(declaredInternalDeps(pkg.name))
      const actual = new Set<string>()
      for (const file of sourceFiles(pkg.dir)) {
        for (const specifier of importSpecifiers(readSource(file))) {
          const target = resolveInternalScope(specifier)
          if (target !== undefined) {
            actual.add(target)
          }
        }
      }
      for (const file of stylesheetFiles(pkg.dir)) {
        for (const specifier of cssImportSpecifiers(readFileSync(`${REPO_ROOT}/${file}`, 'utf8'))) {
          const target = resolveInternalScope(specifier)
          if (target !== undefined) {
            actual.add(target)
          }
        }
      }

      for (const target of actual) {
        if (target !== pkg.name && !declared.has(target)) {
          missing.push(`${pkg.dir} imports ${target} without declaring it`)
        }
      }
      for (const dep of declared) {
        if (!actual.has(dep)) {
          unused.push(`${pkg.dir}/package.json declares unused ${dep}`)
        }
      }
    }

    expect(missing).toEqual([])
    expect(unused).toEqual([])
  })

  it('src trees import @kobato/* only along the DAG, only as declared targets', () => {
    const offenders: string[] = []
    const exceptionKeys = new Set(SRC_IMPORT_EXCEPTIONS.map((entry) => `${entry.file}:${entry.specifier}`))
    const srcTrees = REPO_PACKAGES.filter((pkg) => existsSync(`${REPO_ROOT}/${pkg.dir}/src`))

    for (const pkg of srcTrees) {
      const allowedTargets = SRC_TARGETS[pkg.name]!
      const declared = new Set([...declaredInternalDeps(pkg.name), pkg.name])
      for (const file of sourceFiles(`${pkg.dir}/src`)) {
        for (const specifier of importSpecifiers(readSource(file))) {
          const target = INTERNAL_SCOPES.find((scope) => specifier === scope || specifier.startsWith(`${scope}/`))
          if (target === undefined) {
            continue
          }
          if (exceptionKeys.has(`${file}:${specifier}`)) {
            continue
          }
          if (!allowedTargets.includes(target)) {
            offenders.push(`${file}: ${specifier} (outside the ${pkg.name} src DAG)`)
          } else if (!declared.has(target)) {
            offenders.push(`${file}: ${specifier} (target not declared in ${pkg.dir}/package.json)`)
          }
        }
      }
    }

    expect(offenders).toEqual([])
  })

  it('the directories of the floor package import only along the pinned direction', () => {
    const offenders: string[] = []
    for (const [tree, root] of BASE_TREES) {
      const seen = new Set<string>()
      for (const file of sourceFiles(root)) {
        const directory = file.slice(root.length + 1).split('/')[0]!
        seen.add(directory)
        const allowed =
          (tree === 'tests' && !file.includes('.test.') ? TESTS_FIXTURE_DIRECTORY_TARGETS[directory] : undefined) ??
          BASE_DIRECTORY_TARGETS[directory]
        if (allowed === undefined) {
          offenders.push(`${file}: not under a pinned floor directory`)
          continue
        }
        for (const specifier of importSpecifiers(readSource(file))) {
          if (specifier === `@kobato/base/${directory}` || specifier.startsWith(`@kobato/base/${directory}/`)) {
            continue
          }
          if (tree === 'tests' && specifier.startsWith('@kobato/base/tests/')) {
            continue
          }
          if (tree === 'tests' && (specifier === '@kobato/test' || specifier.startsWith('@kobato/test/'))) {
            continue
          }
          if (specifier.startsWith('@kobato/api/floor/')) {
            continue
          }
          if (
            allowed.some((dir) => specifier === `@kobato/base/${dir}` || specifier.startsWith(`@kobato/base/${dir}/`))
          ) {
            continue
          }
          const target = INTERNAL_SCOPES.find((scope) => specifier === scope || specifier.startsWith(`${scope}/`))
          if (target !== undefined) {
            offenders.push(
              `${file}: ${specifier} (${directory} may import only ${
                allowed.length > 0 ? allowed.map((dir) => `base/${dir}`).join(', ') : 'its own modules'
              })`,
            )
          }
        }
      }
      expect([...seen].sort(), `every pinned floor directory has a ${tree} tree`).toEqual(
        Object.keys(BASE_DIRECTORY_TARGETS).sort(),
      )
    }
    expect(
      offenders,
      'the floor package holds eight directories — i18n, the five base directories (auth, distribution, lexical, ' +
        'sanitize, utils), settings, and catalog. i18n, distribution, and sanitize reach no other directory; utils ' +
        'and auth may reach i18n; lexical may reach utils; settings may reach i18n and the five base directories, ' +
        'never catalog; catalog may reach settings, i18n, and the five base directories. Every directory may import ' +
        'the contract’s floor vocabulary (@kobato/api/floor) — the floor package’s one workspace dependency — and no ' +
        'directory, in src or tests, reaches an sdk, another packages/* module, or an app. The helper files under ' +
        'tests/utils (no .test. in the name) are the fixture bucket: they stage i18n and settings, while the test ' +
        'files beside them follow the utils directory rule; the test trees ride @kobato/test and the package’s own ' +
        'tests/utils helpers',
    ).toEqual([])
  })

  it('the contract is self-contained, and the floor and the sdk reach @kobato/api only', () => {
    const expectations: Record<string, readonly string[]> = {
      'packages/api': [],
      'packages/base': ['@kobato/api'],
      'packages/sdk': ['@kobato/api'],
    }
    const offenders: string[] = []
    for (const [dir, allowed] of Object.entries(expectations)) {
      const own = REPO_PACKAGES.find((pkg) => pkg.dir === dir)!.name
      for (const file of sourceFiles(`${dir}/src`)) {
        for (const specifier of importSpecifiers(readSource(file))) {
          const target = INTERNAL_SCOPES.find((scope) => specifier === scope || specifier.startsWith(`${scope}/`))
          if (target !== undefined && target !== own && !allowed.includes(target)) {
            offenders.push(`${file}: ${specifier}`)
          }
        }
      }
    }
    expect(
      offenders,
      'packages/api/src imports no workspace package — its floor is self-contained; packages/base and ' +
        'packages/sdk import @kobato/api of kobato only',
    ).toEqual([])
  })

  it('the instance driver and process primitives stay product-light and off the build pipeline', () => {
    const offenders: string[] = []
    for (const file of DRIVER_FILES) {
      for (const [specifier, target] of workspaceTargetsOf(file)) {
        if (target === undefined) {
          continue
        }
        if (target === '@kobato/api' && /^@kobato\/api\/floor\/(?:settings|utils)(?:\/|$)/.test(specifier)) {
          continue
        }
        if (
          target === '@kobato/pack' &&
          specifier.startsWith('@kobato/pack/instance/') &&
          !DRIVER_BROWSER_SPECIFIER.test(specifier)
        ) {
          continue
        }
        if (target === '@kobato/test' && specifier === '@kobato/test/repo-root') {
          continue
        }
        offenders.push(`${file}: ${specifier}`)
      }
    }
    expect(
      offenders,
      'tools/pack/src/instance/*.ts (the lifecycle half and client/ with process.ts) drive running processes: they import only ' +
        '@kobato/api/floor/settings, @kobato/api/floor/utils, @kobato/test/repo-root, and their own modules',
    ).toEqual([])
  })

  it('the instance driver never reaches the browser support, and the browser support reaches only the driver client', () => {
    const driverOffenders: string[] = []
    for (const file of DRIVER_FILES) {
      for (const specifier of workspaceTargetsOf(file).map(([specifier]) => specifier)) {
        if (DRIVER_BROWSER_SPECIFIER.test(specifier)) {
          driverOffenders.push(`${file}: ${specifier}`)
        }
      }
    }
    expect(
      driverOffenders,
      'the driver never imports the Playwright journey support under @kobato/pack/instance/browser',
    ).toEqual([])

    const browserOffenders: string[] = []
    for (const file of sourceFiles('tools/pack/src/instance/browser')) {
      for (const [specifier, target] of workspaceTargetsOf(file)) {
        const driverClient = /^@kobato\/pack\/instance\/client\/(?:browser-env|http|rpc)$/
        if (
          target === undefined ||
          (target === '@kobato/pack' &&
            (driverClient.test(specifier) || specifier.startsWith('@kobato/pack/instance/browser/')))
        ) {
          continue
        }
        if (target === '@kobato/api' && /^@kobato\/api\/floor\/utils(?:\/|$)/.test(specifier)) {
          continue
        }
        browserOffenders.push(`${file}: ${specifier}`)
      }
    }
    expect(
      browserOffenders,
      'tools/pack/src/instance/browser/ runs under Playwright: it imports @playwright/test, @kobato/api/floor/utils, the driver client ' +
        '(@kobato/pack/instance/client/*), and its own modules',
    ).toEqual([])
  })

  it('pack → test is the only direction between the two tooling packages', () => {
    const offenders: string[] = []
    for (const file of sourceFiles('tools/test')) {
      for (const specifier of importSpecifiers(readSource(file))) {
        if (specifier === '@kobato/pack' || specifier.startsWith('@kobato/pack/')) {
          offenders.push(`${file}: ${specifier}`)
        }
      }
    }
    expect(offenders, 'nothing under tools/test imports @kobato/pack').toEqual([])
  })

  it('@kobato/test is product-free', () => {
    const offenders: string[] = []
    for (const file of sourceFiles('tools/test')) {
      for (const [specifier, target] of workspaceTargetsOf(file)) {
        if (target !== undefined && target !== '@kobato/test') {
          offenders.push(`${file}: ${specifier}`)
        }
      }
    }
    expect(
      offenders,
      'fixtures, doubles, setups, and the project table import no @kobato/* product package — the live-instance driver ' +
        'and the browser support live in @kobato/pack',
    ).toEqual([])
  })

  it('no source tree imports the fonts addon package', () => {
    const offenders: string[] = []
    for (const pkg of REPO_PACKAGES) {
      if (pkg.name === '@kobato/fonts') {
        continue
      }
      for (const file of sourceFiles(`${pkg.dir}/src`)) {
        for (const specifier of importSpecifiers(readSource(file))) {
          if (specifier === '@kobato/fonts' || specifier.startsWith('@kobato/fonts/')) {
            offenders.push(`${file}: ${specifier}`)
          }
        }
      }
    }
    expect(offenders, 'the addon is reached only through nativeRequire(FONTS_ADDON_SPEC), never an import').toEqual([])
  })

  it("the public packages and kobato's own front-end packages never import a private backend package or an app (ADR-0012 §1 rule 1)", () => {
    const banned = ['@kobato/db', '@kobato/server', '@kobato/fonts', '@/', '@tests/']
    const offenders: string[] = []
    for (const tree of ['packages/api/src', 'packages/ui/src', 'packages/inkling/src', 'packages/sdk/src']) {
      for (const file of sourceFiles(tree)) {
        for (const specifier of importSpecifiers(readSource(file))) {
          if (banned.some((scope) => specifier === scope || specifier.startsWith(scope))) {
            offenders.push(`${file}: ${specifier}`)
          }
        }
      }
    }
    expect(
      offenders,
      'the public packages and the front-end packages never reach the private packages or an app',
    ).toEqual([])
  })

  it('the workspace has exactly the three code roots apps/, packages/, and tools/, and the contract is packages/api', () => {
    expect(
      existsSync(`${REPO_ROOT}/${['sdk', 's'].join('')}`),
      'the retired sdk root directory is gone: the contract moved to packages/api',
    ).toBe(false)
    const roots = new Set(REPO_PACKAGES.map((pkg) => pkg.dir.split('/')[0]))
    expect([...roots].sort(), 'every workspace package sits under apps/, packages/, or tools/').toEqual([
      'apps',
      'packages',
      'tools',
    ])
    expect(
      REPO_PACKAGES.filter((pkg) => pkg.dir === 'packages/api').map((pkg) => pkg.name),
      'the contract the server implements is a package under packages/',
    ).toEqual(['@kobato/api'])
    for (const dir of ['packages/ui', 'packages/inkling']) {
      expect(
        REPO_PACKAGES.some((pkg) => pkg.dir === dir),
        `${dir} is kobato's own front-end package`,
      ).toBe(true)
    }
  })

  it('@kobato/sdk takes its facts as options and never reads an environment variable (ADR-0012 §5)', () => {
    const offenders: string[] = []
    for (const file of sourceFiles('packages/sdk/src')) {
      const source = readSource(file)
      if (source.includes('process.env') || source.includes('import.meta.env')) {
        offenders.push(file)
      }
    }
    expect(
      offenders,
      'the Hono layer reads no process.env or import.meta.env — sayaka maps SAYAKA_* into the options',
    ).toEqual([])
  })

  it('packages/server never imports @kobato/sdk', () => {
    const offenders: string[] = []
    for (const file of sourceFiles('packages/server')) {
      for (const specifier of importSpecifiers(readSource(file))) {
        if (specifier === '@kobato/sdk' || specifier.startsWith('@kobato/sdk/')) {
          offenders.push(`${file}: ${specifier}`)
        }
      }
    }
    expect(
      offenders,
      'the server implements the @kobato/api contract and never depends on the sdk — the sdk is for an application standing in front of kobato',
    ).toEqual([])
  })

  it('only sayaka, the test trees, and the tools import @kobato/sdk', () => {
    const offenders: string[] = []
    for (const file of sourceFiles('apps', 'packages', 'tools')) {
      for (const specifier of importSpecifiers(readSource(file))) {
        if (specifier !== '@kobato/sdk' && !specifier.startsWith('@kobato/sdk/')) {
          continue
        }
        if (
          file.startsWith('apps/sayaka/') ||
          file.startsWith('tools/') ||
          file.startsWith('packages/sdk/') ||
          file.includes('/tests/')
        ) {
          continue
        }
        offenders.push(`${file}: ${specifier}`)
      }
    }
    expect(
      offenders,
      'an application standing in front of kobato declares the sdk; the server and the workspace never import it',
    ).toEqual([])
  })

  it('nothing imports packages/* except the mounting app, its tests, the tools, and packages/* in the admitted direction (ADR-0012 §1 rule 2)', () => {
    const privateTargets = ['@kobato/db', '@kobato/server', '@kobato/fonts']
    const offenders: string[] = []
    for (const file of sourceFiles('apps', 'packages', 'tools')) {
      const importer = packageDirOf(file)
      for (const specifier of importSpecifiers(readSource(file))) {
        const target = privateTargets.find((scope) => specifier === scope || specifier.startsWith(`${scope}/`))
        if (target === undefined) {
          continue
        }
        if (file.startsWith('apps/kobato/') || file.startsWith('tools/')) {
          continue
        }
        const targetDir = REPO_PACKAGES.find((pkg) => pkg.name === target)!.dir
        if (importer === targetDir) {
          continue
        }
        if (importer === 'packages/server' && target === '@kobato/db') {
          continue
        }
        offenders.push(`${file}: ${specifier}`)
      }
    }
    expect(
      offenders,
      'only apps/kobato (source, configs, tests), the tools, and packages/server -> packages/db may reach the private packages',
    ).toEqual([])
  })

  it('the documented src-import exceptions are exactly the pinned list, each type-only', () => {
    for (const { file, specifier } of SRC_IMPORT_EXCEPTIONS) {
      expect(existsSync(`${REPO_ROOT}/${file}`), `${file} no longer exists`).toBe(true)
      const source = readSource(file)
      expect(importSpecifiers(source), `${file} no longer imports ${specifier}`).toContain(specifier)
      expect(isTypeOnlyImport(source, specifier), `${file}: ${specifier} must stay type-only`).toBe(true)
    }

    const exceptionFiles = new Set(SRC_IMPORT_EXCEPTIONS.map((entry) => entry.file))
    const strays: string[] = []
    for (const pkg of REPO_PACKAGES.filter((p) => existsSync(`${REPO_ROOT}/${p.dir}/src`))) {
      const allowedTargets = SRC_TARGETS[pkg.name]!
      for (const file of sourceFiles(`${pkg.dir}/src`)) {
        if (exceptionFiles.has(file)) {
          continue
        }
        for (const specifier of importSpecifiers(readSource(file))) {
          const target = INTERNAL_SCOPES.find((scope) => specifier === scope || specifier.startsWith(`${scope}/`))
          if (target !== undefined && !allowedTargets.includes(target)) {
            strays.push(`${file}: ${specifier}`)
          }
        }
      }
    }
    expect(strays).toEqual([])
  })

  it('no relative import escapes its package boundary', () => {
    const offenders: string[] = []
    const trees = REPO_PACKAGES.flatMap((pkg) =>
      (['src', 'tests'] as const)
        .filter((tree) => existsSync(`${REPO_ROOT}/${pkg.dir}/${tree}`))
        .map((tree) => `${pkg.dir}/${tree}`),
    )

    for (const file of sourceFiles(...trees)) {
      const pkgDir = packageDirOf(file)
      if (pkgDir === null) {
        continue
      }
      for (const specifier of importSpecifiers(readSource(file))) {
        if (!specifier.startsWith('.')) {
          continue
        }
        const resolved = posixNormalize(`${posixDirname(file)}/${specifier}`)
        if (resolved !== pkgDir && !resolved.startsWith(`${pkgDir}/`)) {
          const key = `${file}:${specifier}`
          if (!RELATIVE_ESCAPE_EXCEPTIONS.has(key)) {
            offenders.push(`${file}: ${specifier} escapes ${pkgDir}`)
          }
        }
      }
    }

    expect(offenders).toEqual([])
  })

  it('the @/ app alias appears only inside the three app packages', () => {
    const offenders: string[] = []
    for (const file of sourceFiles('apps', 'packages', 'tools')) {
      if (APP_DIRS.some((dir) => file.startsWith(`${dir}/`))) {
        continue
      }
      for (const specifier of importSpecifiers(readSource(file))) {
        if (specifier.startsWith('@/')) {
          offenders.push(`${file}: ${specifier}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('the @tests alias appears only inside the app test trees', () => {
    const offenders: string[] = []
    for (const file of sourceFiles('apps', 'packages', 'tools')) {
      if (APP_TEST_DIRS.some((dir) => file.startsWith(`${dir}/`))) {
        continue
      }
      for (const specifier of importSpecifiers(readSource(file))) {
        if (specifier.startsWith('@tests/')) {
          offenders.push(`${file}: ${specifier}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('the base tsconfig carries no path table, and only the app tsconfigs declare aliases', () => {
    const base = unsafeCast<{
      compilerOptions: { paths?: unknown }
    }>(JSON.parse(readFileSync(`${REPO_ROOT}/tsconfig.base.json`, 'utf8')))
    expect(base.compilerOptions.paths, 'workspace packages resolve through their package exports').toBeUndefined()

    const expected: Record<string, Record<string, readonly string[]>> = {
      'apps/kobato/tsconfig.json': { '@/*': ['./src/*'], '@tests/*': ['./tests/*'] },
      'apps/sayaka/tsconfig.json': { '@/*': ['./src/*'], '@tests/*': ['./tests/*'] },
      'apps/inkling-demo/tsconfig.json': { '@/*': ['./src/*'] },
    }
    const tsconfigs: string[] = []
    collectTsconfigs(REPO_ROOT, tsconfigs)
    const pathOwners = tsconfigs
      .filter((file) => /"paths"\s*:/.test(readFileSync(file, 'utf8')))
      .map((file) => file.slice(REPO_ROOT.length + 1))
      .sort()
    expect(pathOwners, 'an app owns its own aliases; nothing else declares paths').toEqual(Object.keys(expected).sort())
    for (const [file, paths] of Object.entries(expected)) {
      const parsed = unsafeCast<{
        compilerOptions: { paths: Record<string, readonly string[]> }
      }>(JSON.parse(readFileSync(`${REPO_ROOT}/${file}`, 'utf8')))
      expect(parsed.compilerOptions.paths, file).toEqual(paths)
      for (const target of Object.values(paths).flat()) {
        expect(existsSync(`${REPO_ROOT}/${dirname(file)}/${target.replace(/\*$/, '')}`), `${file}: ${target}`).toBe(
          true,
        )
      }
    }
  })

  it('every workspace specifier in source, test, and config trees resolves through package exports or its app tsconfig aliases', () => {
    const offenders: string[] = []
    const files = sourceFiles('apps', 'packages', 'tools').concat(
      readdirSync(REPO_ROOT).filter((name) => name.endsWith('.config.ts')),
    )
    for (const file of files) {
      const absolute = `${REPO_ROOT}/${file}`
      for (const specifier of importSpecifiers(readSource(file))) {
        if (
          RELATIVE_IMPORT_FILE_EXCEPTIONS.has(file) ||
          !isWorkspaceSpecifier(specifier) ||
          specifier.includes('${') ||
          ASSET_SPECIFIER.test(specifier)
        ) {
          continue
        }
        const resolved = resolveWorkspaceSpecifier(absolute, specifier)
        if (resolved === null) {
          offenders.push(`${file}: ${specifier}`)
        } else {
          expect(existsSync(resolved), `${file}: ${specifier}`).toBe(true)
        }
      }
    }
    expect(offenders, 'a workspace specifier the type checker cannot resolve through exports').toEqual([])
  })

  it('every package a Vite, Vitest, or Playwright config reaches resolves under plain Node', () => {
    const configs = sourceFiles('apps', 'packages', 'tools')
      .concat(readdirSync(REPO_ROOT).filter((name) => CONFIG_FILE.test(name)))
      .filter((file) => CONFIG_FILE.test(file))
    expect(configs.length, 'the walk must find the real config files').toBeGreaterThan(5)
    const seen = new Set<string>()
    const queue = [...configs]
    const offenders: string[] = []
    while (queue.length > 0) {
      const file = queue.pop()!
      if (seen.has(file)) {
        continue
      }
      seen.add(file)
      for (const specifier of importSpecifiers(readSource(file))) {
        if (specifier.includes('${')) {
          continue
        }
        if (specifier.startsWith('.')) {
          if (!configs.includes(file)) {
            offenders.push(`${file}: ${specifier} (a relative import inside a module plain Node loads)`)
          }
          continue
        }
        if (!specifier.startsWith('@kobato/')) {
          continue
        }
        const resolved = resolveWorkspaceSpecifierForNode(specifier)
        if (resolved === null) {
          offenders.push(`${file}: ${specifier} (Vite's config loader externalizes bare imports, so Node resolves it)`)
        } else {
          queue.push(relative(REPO_ROOT, resolved).split(sep).join('/'))
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('inkling exposes no exact-file lean entries beside the source wildcard', () => {
    const exports = packageExports('packages/inkling')
    const structural = Object.keys(exports)
      .filter((key) => !key.includes('*'))
      .sort()
    expect(structural, 'the exact entries are the structural ones').toEqual(
      ['./host-cards', './headless', './types'].sort(),
    )
    expect(exports['./*'], 'every Inkling source module is reachable to the workspace').toEqual(conditional('./src'))
  })

  it('every code-tree wildcard export is the types/default conditional, except the packages a config loader hands to Node', () => {
    for (const pkg of REPO_PACKAGES) {
      const exports = packageExports(pkg.dir)
      for (const [key, target] of Object.entries(exports)) {
        if (!key.includes('*')) {
          continue
        }
        if (NODE_LOADED_PACKAGES.has(pkg.name)) {
          expect(
            typeof target,
            `${pkg.name} ${key}: plain Node loads this package, so the target carries its extension`,
          ).toBe('string')
          expect(unsafeCast<string>(target), `${pkg.name} ${key}`).toMatch(/\.[a-z]+$/)
          continue
        }
        const rest =
          key === './tests/*'
            ? './tests'
            : key === './scripts/*'
              ? './scripts'
              : key === './*'
                ? './src'
                : `./src${key.slice(1, -2)}`
        if (typeof target === 'string') {
          expect(target, `${pkg.name} ${key}: a string wildcard is an asset or stylesheet row`).not.toMatch(/\.tsx?$/)
          continue
        }
        expect(target, `${pkg.name} ${key}`).toEqual(conditional(rest))
      }
    }
  })

  it('source and test trees contain no unregistered relative module imports', () => {
    const governedRoots = [
      'apps/kobato/src',
      'apps/kobato/tests',
      'apps/sayaka/src',
      'apps/sayaka/tests',
      'apps/inkling-demo',
      'packages',
      'tools',
    ] as const

    const offenders: string[] = []
    for (const file of sourceFiles(...governedRoots)) {
      for (const specifier of importSpecifiers(readSource(file))) {
        if (specifier.startsWith('.') && !isAllowedRelativeImport(file, specifier)) {
          offenders.push(`${file}: ${specifier}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('nothing imports the playground', () => {
    expect(packageExports('apps/inkling-demo'), 'the playground exposes no package surface').toEqual({})
    const offenders: string[] = []
    for (const file of sourceFiles('apps', 'packages', 'tools')) {
      for (const specifier of importSpecifiers(readSource(file))) {
        if (specifier === '@kobato/inkling-demo' || specifier.startsWith('@kobato/inkling-demo/')) {
          offenders.push(`${file}: ${specifier}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('package test aliases stay in their own tree, or reach only cross-package tests/utils helpers', () => {
    const offenders: string[] = []
    for (const file of sourceFiles('apps', 'packages', 'tools')) {
      const importingFromTestTree = file.includes('/tests/')
      for (const specifier of importSpecifiers(readSource(file))) {
        const match = /^@kobato\/([^/]+)\/tests(?:\/(.+))?$/.exec(specifier)
        if (!match) {
          continue
        }
        const pkg = REPO_PACKAGES.find((entry) => entry.name === `@kobato/${match[1]}`)
        if (!pkg) {
          offenders.push(`${file}: ${specifier}`)
          continue
        }
        if (file.startsWith(`${pkg.dir}/tests/`)) {
          continue
        }
        const sharedHelper = match[2] !== undefined && match[2].startsWith('utils/')
        if (!importingFromTestTree || !sharedHelper) {
          offenders.push(`${file}: ${specifier}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('workspace package versions stay synchronized', () => {
    const source = unsafeCast<{ version: string }>(
      JSON.parse(readFileSync(`${REPO_ROOT}/apps/kobato/package.json`, 'utf8')),
    )
    for (const pkg of REPO_PACKAGES) {
      const manifest = unsafeCast<{ version: string }>(
        JSON.parse(readFileSync(`${REPO_ROOT}/${pkg.dir}/package.json`, 'utf8')),
      )
      expect(manifest.version, `${pkg.dir}/package.json version`).toBe(source.version)
    }
  })

  it('db and ui expose bounded package surfaces', () => {
    for (const dir of ['packages/db', 'packages/ui']) {
      const manifest = unsafeCast<{
        exports: Record<string, string>
      }>(JSON.parse(readFileSync(`${REPO_ROOT}/${dir}/package.json`, 'utf8')))
      expect(manifest.exports, `${dir} must not expose every source file`).not.toHaveProperty('./*')
    }
  })

  it('canonical test-helper owners expose their test trees through package exports', () => {
    expect(packageExports('packages/base')['./tests/*'], 'packages/base').toEqual('./tests/*.ts')
    expect(packageExports('packages/api')['./tests/*'], 'packages/api').toEqual('./tests/*.ts')
    for (const dir of ['packages/server', 'packages/ui', 'packages/inkling']) {
      expect(packageExports(dir)['./tests/*'], dir).toEqual(conditional('./tests'))
    }
  })

  it('product source trees use package-root imports', () => {
    const rootAnchored = new Set([
      'kobato',
      'sayaka',
      '@kobato/base',
      '@kobato/api',
      '@kobato/db',
      '@kobato/sdk',
      '@kobato/server',
      '@kobato/ui',
      '@kobato/inkling',
      '@kobato/test',
      '@kobato/pack',
    ])
    const offenders: string[] = []
    for (const pkg of REPO_PACKAGES.filter((entry) => rootAnchored.has(entry.name))) {
      for (const file of sourceFiles(`${pkg.dir}/src`)) {
        for (const specifier of importSpecifiers(readSource(file))) {
          if (!specifier.startsWith('.') || specifier.startsWith('./+types/')) {
            continue
          }
          const key = `${file}:${specifier}`
          if (!RELATIVE_ESCAPE_EXCEPTIONS.has(key)) {
            offenders.push(key)
          }
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('no private inkling alias remains: the editor imports itself through its own package specifier', () => {
    const needle = ['inkling', 'internal'].join('-')
    const offenders: string[] = []
    for (const file of sourceFiles('apps', 'packages', 'tools')) {
      if (file !== 'apps/kobato/tests/arch/package-dag.test.ts' && readSource(file).includes(needle)) {
        offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
  })

  it('sayaka and every package reach inkling only through headless, host-cards, cards, styles, or host-context entries, or test-tree helper imports', () => {
    const offenders: string[] = []
    for (const file of sourceFiles('apps', 'packages', 'tools')) {
      if (
        file.startsWith('apps/inkling-demo/') ||
        file.startsWith('apps/kobato/') ||
        file.startsWith('packages/inkling/')
      ) {
        continue
      }
      for (const specifier of importSpecifiers(readSource(file))) {
        if (!specifier.startsWith('@kobato/inkling/')) {
          continue
        }
        if (specifier === '@kobato/inkling/types' && file.endsWith('.d.ts')) {
          continue
        }
        if (
          specifier !== '@kobato/inkling/headless' &&
          !specifier.startsWith('@kobato/inkling/headless/') &&
          specifier !== '@kobato/inkling/host-cards' &&
          !specifier.startsWith('@kobato/inkling/cards/') &&
          specifier !== '@kobato/inkling/context/InklingHostContext' &&
          !specifier.startsWith('@kobato/inkling/styles/')
        ) {
          if (specifier.startsWith('@kobato/inkling/tests/utils/') && file.includes('/tests/')) {
            continue
          }
          offenders.push(`${file}: ${specifier} (deep import past the entry surfaces)`)
        }
      }
    }
    expect(
      offenders,
      'sayaka and the packages compose inkling only through its entry surfaces; the kobato app is the one host that reaches the source wildcard directly (the React barrel is gone)',
    ).toEqual([])
  })

  it('ui imports inkling only for the host bridge context', () => {
    const offenders: string[] = []
    for (const file of sourceFiles('packages/ui/src')) {
      for (const specifier of importSpecifiers(readSource(file))) {
        if (!specifier.startsWith('@kobato/inkling')) {
          continue
        }
        if (
          file === 'packages/ui/src/components/InklingHostBridge.tsx' &&
          specifier === '@kobato/inkling/context/InklingHostContext'
        ) {
          continue
        }
        offenders.push(`${file}: ${specifier} (ui reaches inkling only through InklingHostBridge)`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('server never reaches the React inkling graph', () => {
    const offenders: string[] = []
    for (const file of sourceFiles('packages/server/src')) {
      for (const specifier of importSpecifiers(readSource(file))) {
        if (
          specifier === '@kobato/inkling' ||
          (specifier.startsWith('@kobato/inkling/') && !specifier.startsWith('@kobato/inkling/headless'))
        ) {
          offenders.push(`${file}: ${specifier} (server must use @kobato/inkling/headless)`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
