import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { MONOREPO_WALK_IGNORE_DIRS, expectLivePaths, readSource, walkFiles } from '@tests/arch/repo-files'
import { createWorkspaceModel, DEPENDENCY_KINDS } from '@tests/arch/repo-graph'
import { importDeclarations, importSpecifiers } from '@tests/arch/repo-imports'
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

const model = createWorkspaceModel(REPO_ROOT)

const INTERNAL_SCOPES = model.scopes

const PACK_INTERNAL_SCOPES = INTERNAL_SCOPES.filter((scope) => scope !== 'sayaka')

const APP_DIRS = ['apps/kobato', 'apps/sayaka', 'apps/inkling-demo'] as const

const APP_TEST_DIRS = ['apps/kobato/tests', 'apps/sayaka/tests'] as const

const CONFIG_FILE = /(?:^|\/)(?:vite(?:\.[a-z]+)?|vitest|playwright)\.config\.ts$/

const NODE_LOADED_PACKAGES = new Set(['@kobato/test', '@kobato/pack', '@kobato/api', '@kobato/warmup'])

function conditional(dir: string): { types: string[]; default: string } {
  return { types: [`${dir}/*.ts`, `${dir}/*.tsx`], default: `${dir}/*` }
}

const ALLOWED_DECLARED_INTERNAL_DEPS: Record<string, readonly string[]> = {
  '@kobato/document': ['@kobato/api', '@kobato/test'],
  '@kobato/inkling': ['@kobato/api', '@kobato/document', '@kobato/sdk', '@kobato/test'],

  '@kobato/api': ['@kobato/test'],
  '@kobato/sdk': ['@kobato/api', '@kobato/test'],
  '@kobato/db': ['@kobato/api', '@kobato/document', '@kobato/test'],

  '@kobato/server': ['@kobato/api', '@kobato/db', '@kobato/document', '@kobato/test'],

  '@kobato/test': [],

  kobato: INTERNAL_SCOPES,
  sayaka: ['@kobato/api', '@kobato/sdk', '@kobato/pack', '@kobato/test', '@kobato/warmup'],
  '@kobato/pack': PACK_INTERNAL_SCOPES,
  '@kobato/inkling-demo': INTERNAL_SCOPES,
  '@kobato/fonts': ['@kobato/api', '@kobato/test'],
  '@kobato/warmup': ['@kobato/api', '@kobato/test'],
}

const SRC_TARGETS: Record<string, readonly string[]> = {
  '@kobato/document': ['@kobato/document', '@kobato/api'],
  '@kobato/inkling': ['@kobato/inkling', '@kobato/api', '@kobato/document', '@kobato/sdk'],
  '@kobato/inkling-demo': ['@kobato/inkling-demo', '@kobato/inkling', '@kobato/document', '@kobato/sdk', '@kobato/api'],

  '@kobato/api': ['@kobato/api'],
  '@kobato/sdk': ['@kobato/sdk', '@kobato/api'],
  '@kobato/db': ['@kobato/db', '@kobato/api', '@kobato/document'],
  '@kobato/server': ['@kobato/server', '@kobato/api', '@kobato/db', '@kobato/document'],

  '@kobato/test': ['@kobato/test'],
  kobato: ['kobato', '@kobato/api', '@kobato/document', '@kobato/inkling', '@kobato/server', '@kobato/sdk'],
  sayaka: ['sayaka', '@kobato/api', '@kobato/sdk', '@kobato/warmup'],

  '@kobato/pack': PACK_INTERNAL_SCOPES,
  '@kobato/fonts': ['@kobato/fonts', '@kobato/api'],
  '@kobato/warmup': ['@kobato/warmup', '@kobato/api'],
}

const SRC_IMPORT_EXCEPTIONS: readonly { file: string; specifier: string }[] = []

const RELATIVE_IMPORT_FILE_EXCEPTIONS = new Set([
  'apps/kobato/tests/arch/client-bundle.test.ts',
  'apps/kobato/tests/arch/module-cycles.test.ts',
  'packages/inkling/tests/unit/nodes/card-layering-imports.test.ts',
  'packages/document/tests/unit/nodes/card-layering-imports.test.ts',
  'packages/inkling/tests/unit/utils/utils-import-guard.test.ts',
  'apps/kobato/tests/unit/ui/design/contract/dark-variant.test.ts',
])

function isAllowedRelativeImport(file: string, specifier: string): boolean {
  if (specifier.startsWith('./+types/')) {
    return true
  }
  return RELATIVE_IMPORT_FILE_EXCEPTIONS.has(file)
}

const DRIVER_FILES = model
  .sourceFiles('tools/pack/src/instance')
  .filter((file) => !file.startsWith('tools/pack/src/instance/browser/'))
const DRIVER_BROWSER_SPECIFIER = /^@kobato\/pack\/instance\/browser\//
const DRIVER_RELEASE_SEAM = new Set([
  '@kobato/server/infra/distribution/layout',
  '@kobato/server/infra/distribution/tarball',
])

function rootConfigFiles(): string[] {
  return readdirSync(REPO_ROOT).filter((name) => name.endsWith('.config.ts'))
}

function workspaceTargetsOf(file: string): Array<readonly [string, string | undefined]> {
  return importSpecifiers(readSource(file)).map((specifier) => [specifier, model.targetsOf(specifier)])
}

describe('package DAG', () => {
  it('the workspace dependency graph has no cycle', () => {
    const cycles = model.workspaceDependencyCycles()
    expect(
      cycles,
      `workspace dependency cycles (${DEPENDENCY_KINDS.join(', ')} edges together):\n${cycles.map((cycle) => cycle.join(' -> ')).join('\n')}`,
    ).toEqual([])
  })

  it('every package declares only DAG-allowed @kobato/* dependencies', () => {
    const offenders: string[] = []
    for (const pkg of model.packages) {
      const allowed = ALLOWED_DECLARED_INTERNAL_DEPS[pkg.name]!
      for (const dep of model.internalDependencies(pkg.name)) {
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

    for (const pkg of model.packages) {
      const declared = new Set(model.internalDependencies(pkg.name))
      const actual = new Set<string>()
      for (const file of model.sourceFiles(pkg.dir)) {
        for (const specifier of importSpecifiers(readSource(file))) {
          const target = model.targetsOf(specifier)
          if (target !== undefined) {
            actual.add(target)
          }
        }
      }
      for (const file of model.sourceFiles(pkg.dir, { extensions: ['.css'] })) {
        for (const specifier of model.cssImportSpecifiers(readFileSync(`${REPO_ROOT}/${file}`, 'utf8'))) {
          const target = model.targetsOf(specifier)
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
    const srcTrees = model.packages.filter((pkg) => model.hasSourceTree(pkg))

    for (const pkg of srcTrees) {
      const allowedTargets = SRC_TARGETS[pkg.name]!
      const declared = new Set([...model.internalDependencies(pkg.name), pkg.name])
      for (const file of model.sourceFiles(`${pkg.dir}/src`)) {
        for (const specifier of importSpecifiers(readSource(file))) {
          const target = model.targetsOf(specifier)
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

  it('the contract is self-contained and the sdk reaches @kobato/api only', () => {
    const expectations: Record<string, readonly string[]> = {
      'packages/api': [],
      'packages/sdk': ['@kobato/api'],
    }
    expectLivePaths(Object.keys(expectations), 'the self-contained contract expectations')
    const offenders: string[] = []
    for (const [dir, allowed] of Object.entries(expectations)) {
      const own = model.packages.find((pkg) => pkg.dir === dir)!.name
      for (const file of model.sourceFiles(`${dir}/src`)) {
        for (const specifier of importSpecifiers(readSource(file))) {
          const target = model.targetsOf(specifier)
          if (target !== undefined && target !== own && !allowed.includes(target)) {
            offenders.push(`${file}: ${specifier}`)
          }
        }
      }
    }
    expect(
      offenders,
      'packages/api/src imports no workspace package — its floor is self-contained; packages/sdk imports ' +
        '@kobato/api of kobato only',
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
        if (
          target === '@kobato/server' &&
          file.endsWith('/release-instance.ts') &&
          DRIVER_RELEASE_SEAM.has(specifier)
        ) {
          continue
        }
        if (target === '@kobato/sdk' && file.endsWith('/reference-front.ts') && specifier.startsWith('@kobato/sdk/')) {
          continue
        }
        offenders.push(`${file}: ${specifier}`)
      }
    }
    expect(
      offenders,
      'tools/pack/src/instance/*.ts (the lifecycle half and client/ with process.ts) drive running processes: they import only ' +
        '@kobato/api/floor/settings, @kobato/api/floor/utils, @kobato/test/repo-root, and their own modules — the exceptions are the reference front, whose whole job is to compose @kobato/sdk, and release-instance.ts, which reads a release archive through the same reader the self-update uses',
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
    for (const file of model.sourceFiles('tools/pack/src/instance/browser')) {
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

  it('nothing under tools/test imports another tools package', () => {
    const offenders: string[] = []
    for (const file of model.sourceFiles('tools/test')) {
      for (const specifier of importSpecifiers(readSource(file))) {
        if (
          specifier === '@kobato/pack' ||
          specifier.startsWith('@kobato/pack/') ||
          specifier === '@kobato/warmup' ||
          specifier.startsWith('@kobato/warmup/')
        ) {
          offenders.push(`${file}: ${specifier}`)
        }
      }
    }
    expect(offenders, 'nothing under tools/test imports @kobato/pack or @kobato/warmup').toEqual([])
  })

  it('@kobato/test is product-free', () => {
    const offenders: string[] = []
    for (const file of model.sourceFiles('tools/test')) {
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
    for (const pkg of model.packages) {
      if (pkg.name === '@kobato/fonts') {
        continue
      }
      for (const file of model.sourceFiles(`${pkg.dir}/src`)) {
        for (const specifier of importSpecifiers(readSource(file))) {
          if (specifier === '@kobato/fonts' || specifier.startsWith('@kobato/fonts/')) {
            offenders.push(`${file}: ${specifier}`)
          }
        }
      }
    }
    expect(offenders, 'the addon is reached only through nativeRequire(FONTS_ADDON_SPEC), never an import').toEqual([])
  })

  it("the public packages and kobato's own front-end packages never import a private backend package or an app", () => {
    const banned = ['@kobato/db', '@kobato/server', '@kobato/fonts', '@/', '@tests/']
    const offenders: string[] = []
    for (const tree of ['packages/api/src', 'packages/inkling/src', 'packages/sdk/src']) {
      for (const file of model.sourceFiles(tree)) {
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
    const roots = new Set(model.packages.map((pkg) => pkg.dir.split('/')[0]))
    expect([...roots].sort(), 'every workspace package sits under apps/, packages/, or tools/').toEqual([
      'apps',
      'packages',
      'tools',
    ])
    expect(
      model.packages.filter((pkg) => pkg.dir === 'packages/api').map((pkg) => pkg.name),
      'the contract the server implements is a package under packages/',
    ).toEqual(['@kobato/api'])
    expect(
      existsSync(`${REPO_ROOT}/packages/ui`),
      'packages/ui is gone: the design system is apps/kobato/src/ui/design',
    ).toBe(false)
    expect(
      existsSync(`${REPO_ROOT}/packages/base`),
      'packages/base is gone: its modules sit in api/floor, server, and the apps',
    ).toBe(false)
    for (const dir of ['packages/inkling']) {
      expect(
        model.packages.some((pkg) => pkg.dir === dir),
        `${dir} is kobato's own front-end package`,
      ).toBe(true)
    }
  })

  it('@kobato/sdk takes its facts as options and never reads an environment variable', () => {
    const offenders: string[] = []
    for (const file of model.sourceFiles('packages/sdk/src')) {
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

  it('the backend reaches the document model through @kobato/document and never imports the editor', () => {
    const offenders: string[] = []
    const trees = ['packages/server/src', 'packages/server/tests', 'packages/db/src', 'packages/db/tests']
    expectLivePaths(trees, 'the backend trees')
    for (const tree of trees) {
      for (const file of model.sourceFiles(tree)) {
        for (const specifier of importSpecifiers(readSource(file))) {
          if (specifier === '@kobato/inkling' || specifier.startsWith('@kobato/inkling/')) {
            offenders.push(`${file}: ${specifier}`)
          }
        }
      }
    }
    expect(offenders, 'the backend projects through the document model, never through the editor').toEqual([])
  })

  it('packages/server never imports @kobato/sdk', () => {
    const offenders: string[] = []
    for (const file of model.sourceFiles('packages/server')) {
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

  it('only the front-ends, the editor, the test trees, and the tools import @kobato/sdk — never a backend package', () => {
    const offenders: string[] = []
    for (const file of model.sourceFiles('apps', 'packages', 'tools')) {
      for (const specifier of importSpecifiers(readSource(file))) {
        if (specifier !== '@kobato/sdk' && !specifier.startsWith('@kobato/sdk/')) {
          continue
        }
        if (
          file.startsWith('apps/sayaka/') ||
          file.startsWith('apps/kobato/') ||
          file.startsWith('apps/inkling-demo/') ||
          file.startsWith('packages/inkling/') ||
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

  it('nothing imports packages/* except the mounting app, its tests, the tools, and packages/* in the admitted direction', () => {
    const privateTargets = ['@kobato/db', '@kobato/server', '@kobato/fonts']
    const offenders: string[] = []
    for (const file of model.sourceFiles('apps', 'packages', 'tools')) {
      const importer = model.packageDirOf(file)
      for (const specifier of importSpecifiers(readSource(file))) {
        const target = privateTargets.find((scope) => specifier === scope || specifier.startsWith(`${scope}/`))
        if (target === undefined) {
          continue
        }
        if (file.startsWith('apps/kobato/') || file.startsWith('tools/')) {
          continue
        }
        const targetDir = model.packages.find((pkg) => pkg.name === target)!.dir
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
    expectLivePaths(
      SRC_IMPORT_EXCEPTIONS.map(({ file }) => file),
      'SRC_IMPORT_EXCEPTIONS',
    )
    for (const { file, specifier } of SRC_IMPORT_EXCEPTIONS) {
      const source = readSource(file)
      expect(importSpecifiers(source), `${file} no longer imports ${specifier}`).toContain(specifier)
      const occurrences = importDeclarations(source).filter((occurrence) => occurrence.specifier === specifier)
      expect(
        occurrences.length > 0 && occurrences.every((occurrence) => occurrence.typeOnly),
        `${file}: ${specifier} must stay type-only`,
      ).toBe(true)
    }

    const exceptionFiles = new Set(SRC_IMPORT_EXCEPTIONS.map((entry) => entry.file))
    const strays: string[] = []
    for (const pkg of model.packages.filter((p) => model.hasSourceTree(p))) {
      const allowedTargets = SRC_TARGETS[pkg.name]!
      for (const file of model.sourceFiles(`${pkg.dir}/src`)) {
        if (exceptionFiles.has(file)) {
          continue
        }
        for (const specifier of importSpecifiers(readSource(file))) {
          const target = model.targetsOf(specifier)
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
    const trees = model.packages.flatMap((pkg) =>
      (['src', 'tests'] as const)
        .filter((tree) => existsSync(`${REPO_ROOT}/${pkg.dir}/${tree}`))
        .map((tree) => `${pkg.dir}/${tree}`),
    )

    for (const file of model.sourceFiles(...trees)) {
      const pkgDir = model.packageDirOf(file)
      if (pkgDir === null) {
        continue
      }
      for (const specifier of importSpecifiers(readSource(file))) {
        if (!specifier.startsWith('.')) {
          continue
        }
        const resolved = posixNormalize(`${posixDirname(file)}/${specifier}`)
        if (resolved !== pkgDir && !resolved.startsWith(`${pkgDir}/`)) {
          offenders.push(`${file}: ${specifier} escapes ${pkgDir}`)
        }
      }
    }

    expect(offenders).toEqual([])
  })

  it('the @/ app alias appears only inside the three app packages', () => {
    const offenders: string[] = []
    for (const file of model.sourceFiles('apps', 'packages', 'tools')) {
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
    for (const file of model.sourceFiles('apps', 'packages', 'tools')) {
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
    expectLivePaths(Object.keys(expected), 'the alias-owning tsconfig table')
    const pathOwners = walkFiles('.', { extensions: null, ignore: MONOREPO_WALK_IGNORE_DIRS, missing: 'skip' })
      .filter((file) => /(?:^|\/)tsconfig(?:\..+)?\.json$/.test(file))
      .filter((file) => /"paths"\s*:/.test(readFileSync(`${REPO_ROOT}/${file}`, 'utf8')))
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
    const files = model.sourceFiles('apps', 'packages', 'tools').concat(rootConfigFiles())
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
    const configs = model
      .sourceFiles('apps', 'packages', 'tools')
      .concat(rootConfigFiles())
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
    const exports = model.exportsOf('packages/inkling')
    const structural = Object.keys(exports)
      .filter((key) => !key.includes('*'))
      .sort()
    expect(structural, 'the exact entries are the structural ones').toEqual(['./host-cards', './types'].sort())
    expect(exports['./*'], 'every Inkling source module is reachable to the workspace').toEqual(conditional('./src'))
  })

  it('every code-tree wildcard export is the types/default conditional, except the packages a config loader hands to Node', () => {
    for (const pkg of model.packages) {
      const exports = model.exportsOf(pkg.dir)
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
    expectLivePaths([...RELATIVE_IMPORT_FILE_EXCEPTIONS], 'RELATIVE_IMPORT_FILE_EXCEPTIONS')
    const governedRoots = [
      'apps/kobato/src',
      'apps/kobato/tests',
      'apps/sayaka/src',
      'apps/sayaka/tests',
      'apps/inkling-demo',
      'packages',
      'tools',
    ] as const

    expectLivePaths([...governedRoots], 'governedRoots')
    const offenders: string[] = []
    for (const file of model.sourceFiles(...governedRoots)) {
      for (const specifier of importSpecifiers(readSource(file))) {
        if (specifier.startsWith('.') && !isAllowedRelativeImport(file, specifier)) {
          offenders.push(`${file}: ${specifier}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('nothing imports the playground', () => {
    expect(model.exportsOf('apps/inkling-demo'), 'the playground exposes no package surface').toEqual({})
    const offenders: string[] = []
    for (const file of model.sourceFiles('apps', 'packages', 'tools')) {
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
    for (const file of model.sourceFiles('apps', 'packages', 'tools')) {
      const importingFromTestTree = file.includes('/tests/')
      for (const specifier of importSpecifiers(readSource(file))) {
        const match = /^@kobato\/([^/]+)\/tests(?:\/(.+))?$/.exec(specifier)
        if (!match) {
          continue
        }
        const pkg = model.packages.find((entry) => entry.name === `@kobato/${match[1]}`)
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
    const source = model.manifestOf('apps/kobato')
    for (const pkg of model.packages) {
      const manifest = model.manifestOf(pkg.dir)
      expect(manifest.version, `${pkg.dir}/package.json version`).toBe(source.version)
    }
  })

  it('db exposes a bounded package surface', () => {
    for (const dir of ['packages/db']) {
      const exports = model.exportsOf(dir)
      expect(exports, `${dir} must not expose every source file`).not.toHaveProperty('./*')
    }
  })

  it('canonical test-helper owners expose their test trees through package exports', () => {
    expect(model.exportsOf('packages/api')['./tests/*'], 'packages/api').toEqual('./tests/*.ts')
    for (const dir of ['packages/server', 'packages/inkling']) {
      expect(model.exportsOf(dir)['./tests/*'], dir).toEqual(conditional('./tests'))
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
      '@kobato/inkling',
      '@kobato/test',
      '@kobato/pack',
      '@kobato/warmup',
    ])
    const offenders: string[] = []
    for (const pkg of model.packages.filter((entry) => rootAnchored.has(entry.name))) {
      for (const file of model.sourceFiles(`${pkg.dir}/src`)) {
        for (const specifier of importSpecifiers(readSource(file))) {
          if (!specifier.startsWith('.') || specifier.startsWith('./+types/')) {
            continue
          }
          offenders.push(`${file}:${specifier}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('no private inkling alias remains: the editor imports itself through its own package specifier', () => {
    const needle = ['inkling', 'internal'].join('-')
    const offenders: string[] = []
    for (const file of model.sourceFiles('apps', 'packages', 'tools')) {
      if (file !== 'apps/kobato/tests/arch/package-dag.test.ts' && readSource(file).includes(needle)) {
        offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
  })

  it('sayaka and every package reach inkling only through host-cards or styles entries, or test-tree helper imports', () => {
    const offenders: string[] = []
    for (const file of model.sourceFiles('apps', 'packages', 'tools')) {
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
        if (specifier !== '@kobato/inkling/host-cards' && !specifier.startsWith('@kobato/inkling/styles/')) {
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

  it("the design system imports no inkling — the host bridge context is the sdk's", () => {
    const offenders: string[] = []
    for (const file of model.sourceFiles('apps/kobato/src/ui/design')) {
      for (const specifier of importSpecifiers(readSource(file))) {
        if (specifier === '@kobato/inkling' || specifier.startsWith('@kobato/inkling/')) {
          offenders.push(`${file}: ${specifier} (the design system reaches inkling through nothing)`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('server never reaches the React inkling graph', () => {
    const offenders: string[] = []
    for (const file of model.sourceFiles('packages/server/src')) {
      for (const specifier of importSpecifiers(readSource(file))) {
        if (
          specifier === '@kobato/inkling' ||
          (specifier.startsWith('@kobato/inkling/') && !specifier.startsWith('@kobato/document/headless'))
        ) {
          offenders.push(`${file}: ${specifier} (server must use @kobato/document/headless)`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
