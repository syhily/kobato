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
const CONFIG_PACKAGE = '@kobato/tsconfig'

const APP_DIRS = ['apps/kobato', 'apps/sayaka', 'apps/inkling-demo'] as const

const APP_TEST_DIRS = ['apps/kobato/tests', 'apps/sayaka/tests'] as const

const CONFIG_FILE = /(?:^|\/)(?:vite(?:\.[a-z]+)?|vitest|playwright)\.config\.ts$/

type ExportTarget = string | readonly ExportTarget[] | { readonly [condition: string]: ExportTarget }

const NODE_LOADED_PACKAGES = new Set(['@kobato/test', '@kobato/pack', '@kobato/instance', '@kobato/base'])

function packageExports(dir: string): Record<string, ExportTarget> {
  return (
    (JSON.parse(readFileSync(`${REPO_ROOT}/${dir}/package.json`, 'utf8')) as { exports?: Record<string, ExportTarget> })
      .exports ?? {}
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

const SHARED_SPLIT = ['@kobato/base', '@kobato/catalog', '@kobato/i18n', '@kobato/settings'] as const

const API_SHARED_DEPS = ['@kobato/base', '@kobato/catalog', '@kobato/settings', '@kobato/i18n'] as const

const BASE_TREES = [
  ['src', 'shared/base/src'],
  ['tests', 'shared/base/tests'],
] as const
const BASE_DIRECTORY_TARGETS: Record<string, readonly string[]> = {
  auth: ['@kobato/i18n'],
  assets: [],
  distribution: [],
  lexical: [],
  sanitize: [],
  utils: ['@kobato/i18n'],
}
const BASE_CROSS_DIRECTORY_ALLOWLIST: Record<string, readonly string[]> = {
  lexical: ['@kobato/base/utils/'],
}

const INTERNAL_SCOPES = REPO_PACKAGES.map((pkg) => pkg.name)

const PACK_INTERNAL_SCOPES = INTERNAL_SCOPES.filter((scope) => scope !== 'sayaka')

const ALLOWED_DECLARED_INTERNAL_DEPS: Record<string, readonly string[]> = {
  '@kobato/tsconfig': [],
  '@kobato/inkling': ['@kobato/base', '@kobato/i18n', '@kobato/ui', '@kobato/test'],
  '@kobato/comments': ['@kobato/base', '@kobato/i18n', '@kobato/ui', '@kobato/inkling', '@kobato/test'],

  '@kobato/base': ['@kobato/i18n', '@kobato/test'],
  '@kobato/catalog': ['@kobato/settings', '@kobato/i18n', '@kobato/base', '@kobato/test'],
  '@kobato/i18n': ['@kobato/test'],
  '@kobato/settings': ['@kobato/i18n', '@kobato/base', '@kobato/test'],

  '@kobato/api': [...API_SHARED_DEPS, '@kobato/test'],
  '@kobato/perimeter': ['@kobato/api', '@kobato/base', '@kobato/test'],
  '@kobato/db': ['@kobato/settings', '@kobato/inkling', '@kobato/test', '@kobato/base'],

  '@kobato/server': ['@kobato/api', '@kobato/db', '@kobato/inkling', '@kobato/test', ...SHARED_SPLIT],
  '@kobato/ui': ['@kobato/api', '@kobato/base', '@kobato/settings', '@kobato/i18n', '@kobato/test'],

  '@kobato/test': [],
  '@kobato/instance': ['@kobato/settings', '@kobato/base', '@kobato/test'],

  kobato: INTERNAL_SCOPES,
  sayaka: [
    '@kobato/api',
    '@kobato/base',
    '@kobato/catalog',
    '@kobato/comments',
    '@kobato/i18n',
    '@kobato/inkling',
    '@kobato/instance',
    '@kobato/pack',
    '@kobato/perimeter',
    '@kobato/settings',
    '@kobato/test',
    '@kobato/ui',
  ],
  '@kobato/pack': PACK_INTERNAL_SCOPES,
  '@kobato/trace': INTERNAL_SCOPES,
  '@kobato/inkling-demo': INTERNAL_SCOPES,
  '@kobato/font-split': ['@kobato/test', '@kobato/base'],
}

const SRC_TARGETS: Record<string, readonly string[]> = {
  '@kobato/inkling': ['@kobato/inkling', '@kobato/ui', '@kobato/i18n', '@kobato/base'],
  '@kobato/comments': ['@kobato/comments', '@kobato/inkling', '@kobato/ui', '@kobato/i18n', '@kobato/base'],
  '@kobato/inkling-demo': ['@kobato/inkling-demo', '@kobato/inkling', '@kobato/ui', '@kobato/i18n'],
  '@kobato/base': ['@kobato/base', '@kobato/i18n'],
  '@kobato/catalog': ['@kobato/catalog', '@kobato/settings', '@kobato/i18n', '@kobato/base'],
  '@kobato/i18n': ['@kobato/i18n'],
  '@kobato/settings': ['@kobato/settings', '@kobato/i18n', '@kobato/base'],

  '@kobato/api': ['@kobato/api', ...API_SHARED_DEPS],
  '@kobato/perimeter': ['@kobato/perimeter', '@kobato/api', '@kobato/base'],
  '@kobato/db': ['@kobato/db', '@kobato/settings', '@kobato/inkling', '@kobato/base'],
  '@kobato/server': ['@kobato/server', '@kobato/api', '@kobato/db', '@kobato/inkling', ...SHARED_SPLIT],
  '@kobato/ui': ['@kobato/ui', '@kobato/api', '@kobato/base', '@kobato/settings', '@kobato/i18n'],

  '@kobato/test': ['@kobato/test'],
  '@kobato/instance': ['@kobato/instance', '@kobato/settings', '@kobato/base', '@kobato/test'],
  kobato: [
    'kobato',
    '@kobato/api',
    '@kobato/base',
    '@kobato/catalog',
    '@kobato/comments',
    '@kobato/i18n',
    '@kobato/inkling',
    '@kobato/server',
    '@kobato/settings',
    '@kobato/ui',
  ],
  sayaka: [
    'sayaka',
    '@kobato/api',
    '@kobato/base',
    '@kobato/catalog',
    '@kobato/comments',
    '@kobato/i18n',
    '@kobato/inkling',
    '@kobato/perimeter',
    '@kobato/settings',
    '@kobato/ui',
  ],

  '@kobato/pack': PACK_INTERNAL_SCOPES,
  '@kobato/trace': INTERNAL_SCOPES,
  '@kobato/font-split': ['@kobato/font-split'],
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
  'sdks/inkling/tests/unit/nodes/card-layering-imports.test.ts',
  'sdks/inkling/tests/unit/utils/utils-import-guard.test.ts',
  'sdks/ui/tests/unit/contract/dark-variant.test.ts',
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
  return JSON.parse(readFileSync(`${REPO_ROOT}/${dir}/package.json`, 'utf8')) as DependencyKinds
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

const DRIVER_FILES = sourceFiles('tools/instance/src').filter((file) => !file.startsWith('tools/instance/src/browser/'))
const DRIVER_BROWSER_SPECIFIER = /^@kobato\/instance\/browser\//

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
        if (dep === CONFIG_PACKAGE) {
          continue
        }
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

      const tsconfig = `${REPO_ROOT}/${pkg.dir}/tsconfig.json`
      if (existsSync(tsconfig) && readFileSync(tsconfig, 'utf8').includes(`${CONFIG_PACKAGE}/`)) {
        actual.add(CONFIG_PACKAGE)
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

  it('the directories inside base import workspace packages only along the pinned direction', () => {
    const offenders: string[] = []
    for (const [tree, root] of BASE_TREES) {
      const seen = new Set<string>()
      for (const file of sourceFiles(root)) {
        const directory = file.slice(root.length + 1).split('/')[0]!
        seen.add(directory)
        const allowed = BASE_DIRECTORY_TARGETS[directory]
        if (allowed === undefined) {
          offenders.push(`${file}: not under a pinned base directory`)
          continue
        }
        for (const specifier of importSpecifiers(readSource(file))) {
          if (specifier === `@kobato/base/${directory}` || specifier.startsWith(`@kobato/base/${directory}/`)) {
            continue
          }
          if ((BASE_CROSS_DIRECTORY_ALLOWLIST[directory] ?? []).some((prefix) => specifier.startsWith(prefix))) {
            continue
          }
          const target = INTERNAL_SCOPES.find((scope) => specifier === scope || specifier.startsWith(`${scope}/`))
          if (target !== undefined && !allowed.includes(target)) {
            offenders.push(
              `${file}: ${specifier} (base/${directory} may import only ${allowed.length > 0 ? allowed.join(', ') : 'its own modules'})`,
            )
          }
        }
      }
      expect([...seen].sort(), `every pinned base directory has a ${tree} tree`).toEqual(
        Object.keys(BASE_DIRECTORY_TARGETS).sort(),
      )
    }
    expect(
      offenders,
      'base holds six directories that keep their names: auth and utils reach only i18n; lexical reaches no workspace ' +
        'package beyond the one sanctioned cross-directory edge to base/utils (unsafe-cast); assets, distribution, and ' +
        'sanitize reach no workspace package; and no directory, in src or tests, reaches another directory of base ' +
        'beyond that edge, nor settings, catalog, the api, or anything above the floor',
    ).toEqual([])
  })

  it('the instance driver and process primitives stay product-light and off the build pipeline', () => {
    const offenders: string[] = []
    for (const file of DRIVER_FILES) {
      for (const [specifier, target] of workspaceTargetsOf(file)) {
        if (target === undefined || target === '@kobato/settings') {
          continue
        }
        if (target === '@kobato/base' && /^@kobato\/base\/utils(?:\/|$)/.test(specifier)) {
          continue
        }
        if (target === '@kobato/instance' && !DRIVER_BROWSER_SPECIFIER.test(specifier)) {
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
      'tools/instance/src/*.ts (the lifecycle half and client/ with process.ts) drive running processes: they import only ' +
        '@kobato/settings, @kobato/base/utils, @kobato/test/repo-root, and their own modules',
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
      'the driver never imports the Playwright journey support under @kobato/instance/browser',
    ).toEqual([])

    const browserOffenders: string[] = []
    for (const file of sourceFiles('tools/instance/src/browser')) {
      for (const [specifier, target] of workspaceTargetsOf(file)) {
        const driverClient = /^@kobato\/instance\/client\/(?:browser-env|http|rpc)$/
        if (
          target === undefined ||
          (target === '@kobato/instance' &&
            (driverClient.test(specifier) || specifier.startsWith('@kobato/instance/browser/')))
        ) {
          continue
        }
        if (target === '@kobato/base' && /^@kobato\/base\/utils(?:\/|$)/.test(specifier)) {
          continue
        }
        browserOffenders.push(`${file}: ${specifier}`)
      }
    }
    expect(
      browserOffenders,
      'tools/instance/src/browser/ runs under Playwright: it imports @playwright/test, @kobato/base/utils, the driver client ' +
        '(@kobato/instance/client/*), and its own modules',
    ).toEqual([])
  })

  it('pack → instance → test is the only direction between the three tooling packages', () => {
    const offenders: string[] = []
    for (const file of sourceFiles('tools/test', 'tools/instance')) {
      for (const specifier of importSpecifiers(readSource(file))) {
        if (specifier === '@kobato/pack' || specifier.startsWith('@kobato/pack/')) {
          offenders.push(`${file}: ${specifier}`)
        }
      }
    }
    for (const file of sourceFiles('tools/test')) {
      for (const specifier of importSpecifiers(readSource(file))) {
        if (specifier === '@kobato/instance' || specifier.startsWith('@kobato/instance/')) {
          offenders.push(`${file}: ${specifier}`)
        }
      }
    }
    expect(
      offenders,
      'nothing under tools/test or tools/instance imports @kobato/pack, and nothing under tools/test imports @kobato/instance',
    ).toEqual([])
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
        'and the browser support live in @kobato/instance',
    ).toEqual([])
  })

  it('no source tree imports the font-split addon package', () => {
    const offenders: string[] = []
    for (const pkg of REPO_PACKAGES) {
      if (pkg.name === '@kobato/font-split') {
        continue
      }
      for (const file of sourceFiles(`${pkg.dir}/src`)) {
        for (const specifier of importSpecifiers(readSource(file))) {
          if (specifier === '@kobato/font-split' || specifier.startsWith('@kobato/font-split/')) {
            offenders.push(`${file}: ${specifier}`)
          }
        }
      }
    }
    expect(
      offenders,
      'the addon is reached only through nativeRequire(FONT_SPLIT_ADDON_SPEC), never an import',
    ).toEqual([])
  })

  it('an sdk package never imports a packages/* package or an app (ADR-0012 §1 rule 1)', () => {
    const banned = ['@kobato/db', '@kobato/server', '@kobato/font-split', '@/', '@tests/']
    const offenders: string[] = []
    for (const tree of ['sdks/api/src', 'sdks/ui/src', 'sdks/inkling/src', 'sdks/perimeter/src']) {
      for (const file of sourceFiles(tree)) {
        for (const specifier of importSpecifiers(readSource(file))) {
          if (banned.some((scope) => specifier === scope || specifier.startsWith(scope))) {
            offenders.push(`${file}: ${specifier}`)
          }
        }
      }
    }
    expect(offenders, 'the public surface never reaches the private packages or an app').toEqual([])
  })

  it('@kobato/perimeter takes its facts as options and never reads an environment variable (ADR-0012 §5)', () => {
    const offenders: string[] = []
    for (const file of sourceFiles('sdks/perimeter/src')) {
      const source = readSource(file)
      if (source.includes('process.env') || source.includes('import.meta.env')) {
        offenders.push(file)
      }
    }
    expect(
      offenders,
      'the perimeter reads no process.env or import.meta.env — sayaka maps SAYAKA_* into the options',
    ).toEqual([])
  })

  it('nothing imports packages/* except the mounting app, its tests, the tools, and packages/* in the admitted direction (ADR-0012 §1 rule 2)', () => {
    const privateTargets = ['@kobato/db', '@kobato/server', '@kobato/font-split']
    const offenders: string[] = []
    for (const file of sourceFiles('apps', 'packages', 'sdks', 'shared', 'tools')) {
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
    for (const file of sourceFiles('apps', 'packages', 'sdks', 'shared', 'tools')) {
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
    for (const file of sourceFiles('apps', 'packages', 'sdks', 'shared', 'tools')) {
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
    const base = JSON.parse(readFileSync(`${REPO_ROOT}/tools/tsconfig/tsconfig.base.json`, 'utf8')) as {
      compilerOptions: { paths?: unknown }
    }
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
      const parsed = JSON.parse(readFileSync(`${REPO_ROOT}/${file}`, 'utf8')) as {
        compilerOptions: { paths: Record<string, readonly string[]> }
      }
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
    const files = sourceFiles('apps', 'packages', 'sdks', 'shared', 'tools').concat(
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
    const configs = sourceFiles('apps', 'packages', 'sdks', 'shared', 'tools')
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

  it('inkling exposes its pinned exact-file lean entries beside the source wildcard', () => {
    const LEAN_ENTRIES: Record<string, string> = {
      './host-composer': './src/components/InklingHostComposer.tsx',
      './surface': './src/components/InklingSurface.tsx',
      './use-editor-surface': './src/hooks/use-editor-surface.ts',
      './block-quote-aside-cycle': './src/hooks/block-quote-aside-cycle.ts',
      './load-inkling-labels': './src/labels/load-inkling-labels.ts',
      './labels': './src/labels/inkling-labels.ts',
      './base-nodes': './src/nodes/base-nodes.ts',
      './exclude-base-nodes': './src/nodes/exclude-base-nodes.ts',
      './code-block-node': './src/nodes/CodeBlockNode.ts',
      './code-block-transformer': './src/markdown/code-block-transformer.ts',
      './lazy-paste-dialect': './src/markdown/lazy-paste-dialect.ts',
      './transformers-core': './src/markdown/transformers-core.ts',
      './cardless-core-plugins': './src/plugins/cardless-core-plugins.tsx',
      './decorate-code-block-card': './src/nodes/decorate-code-block.tsx',
    }
    const exports = packageExports('sdks/inkling')
    const structural = Object.keys(exports)
      .filter((key) => !key.includes('*') && !(key in LEAN_ENTRIES))
      .sort()
    expect(structural, 'the exact entries outside the lean set are the structural ones').toEqual(
      ['.', './host-cards', './headless', './types'].sort(),
    )
    for (const [key, target] of Object.entries(LEAN_ENTRIES)) {
      expect(exports[key], `the lean entry ${key} is an exact-file decision`).toBe(target)
      expect(existsSync(`${REPO_ROOT}/sdks/inkling/${target.slice(2)}`), key).toBe(true)
    }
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
          expect(target as string, `${pkg.name} ${key}`).toMatch(/\.[a-z]+$/)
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
      'sdks',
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
    for (const file of sourceFiles('apps', 'packages', 'sdks', 'shared', 'tools')) {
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
    for (const file of sourceFiles('apps', 'packages', 'sdks', 'shared', 'tools')) {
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
    const source = JSON.parse(readFileSync(`${REPO_ROOT}/apps/kobato/package.json`, 'utf8')) as { version: string }
    for (const pkg of REPO_PACKAGES) {
      const manifest = JSON.parse(readFileSync(`${REPO_ROOT}/${pkg.dir}/package.json`, 'utf8')) as { version: string }
      expect(manifest.version, `${pkg.dir}/package.json version`).toBe(source.version)
    }
  })

  it('db and ui expose bounded package surfaces', () => {
    for (const dir of ['packages/db', 'sdks/ui']) {
      const manifest = JSON.parse(readFileSync(`${REPO_ROOT}/${dir}/package.json`, 'utf8')) as {
        exports: Record<string, string>
      }
      expect(manifest.exports, `${dir} must not expose every source file`).not.toHaveProperty('./*')
    }
  })

  it('canonical test-helper owners expose their test trees through package exports', () => {
    for (const dir of [
      'shared/settings',
      'shared/i18n',
      'sdks/api',
      'packages/server',
      'sdks/ui',
      'sdks/inkling',
      'sdks/comments',
    ]) {
      expect(packageExports(dir)['./tests/*'], dir).toEqual(conditional('./tests'))
    }
  })

  it('product source trees use package-root imports', () => {
    const rootAnchored = new Set([
      'kobato',
      'sayaka',
      ...SHARED_SPLIT,
      '@kobato/api',
      '@kobato/comments',
      '@kobato/db',
      '@kobato/perimeter',
      '@kobato/server',
      '@kobato/ui',
      '@kobato/inkling',
      '@kobato/test',
      '@kobato/pack',
      '@kobato/trace',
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
    for (const file of sourceFiles('apps', 'packages', 'sdks', 'shared', 'tools')) {
      if (file !== 'apps/kobato/tests/arch/package-dag.test.ts' && readSource(file).includes(needle)) {
        offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
  })

  it('inkling is reached only through its barrel, its pinned exact-file entries, headless, host-cards, or styles entries, or test-tree helper imports', () => {
    const LEAN_ENTRY_SPECIFIERS = new Set([
      '@kobato/inkling/host-composer',
      '@kobato/inkling/surface',
      '@kobato/inkling/use-editor-surface',
      '@kobato/inkling/block-quote-aside-cycle',
      '@kobato/inkling/load-inkling-labels',
      '@kobato/inkling/labels',
      '@kobato/inkling/base-nodes',
      '@kobato/inkling/exclude-base-nodes',
      '@kobato/inkling/code-block-node',
      '@kobato/inkling/code-block-transformer',
      '@kobato/inkling/lazy-paste-dialect',
      '@kobato/inkling/transformers-core',
      '@kobato/inkling/cardless-core-plugins',
      '@kobato/inkling/decorate-code-block-card',
    ])
    const whiteBoxHostPin = 'apps/kobato/tests/unit/ui/editor/cards/host-cards.test.tsx'
    const offenders: string[] = []
    for (const file of sourceFiles('apps', 'packages', 'sdks', 'shared', 'tools')) {
      if (file.startsWith('apps/inkling-demo/') || file.startsWith('sdks/inkling/') || file === whiteBoxHostPin) {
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
          !LEAN_ENTRY_SPECIFIERS.has(specifier) &&
          !specifier.startsWith('@kobato/inkling/styles/')
        ) {
          if (specifier.startsWith('@kobato/inkling/tests/utils/') && file.includes('/tests/')) {
            continue
          }
          offenders.push(`${file}: ${specifier} (deep import past the entry surfaces)`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('server never reaches the React inkling barrel', () => {
    const offenders: string[] = []
    for (const file of sourceFiles('packages/server/src')) {
      for (const specifier of importSpecifiers(readSource(file))) {
        if (specifier === '@kobato/inkling') {
          offenders.push(`${file}: ${specifier} (server must use @kobato/inkling/headless)`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
