import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { MONOREPO_WALK_IGNORE_DIRS, WORKSPACE_WALK_IGNORE_DIRS, walkFiles } from '@tests/arch/repo-files'
import { existsSync, readFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

export interface WorkspacePackage {
  name: string
  dir: string
}

export type ExportTarget = string | readonly ExportTarget[] | { readonly [condition: string]: ExportTarget }

export interface PackageManifest {
  readonly name?: string
  readonly version?: string
  readonly exports?: Record<string, ExportTarget>
  readonly dependencies?: Record<string, string>
  readonly devDependencies?: Record<string, string>
  readonly optionalDependencies?: Record<string, string>
  readonly peerDependencies?: Record<string, string>
}

export const DEPENDENCY_KINDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'] as const

export type DependencyKind = (typeof DEPENDENCY_KINDS)[number]

export interface SourceFilesOptions {
  readonly extensions?: readonly string[]
}

export interface WorkspaceModel {
  readonly packages: readonly WorkspacePackage[]
  readonly scopes: readonly string[]
  packageOf(file: string): WorkspacePackage | null
  packageDirOf(file: string): string | null
  exportsOf(dir: string): Record<string, ExportTarget>
  manifestOf(dir: string): PackageManifest
  declaredDependencies(pkg: string, kinds?: readonly DependencyKind[]): string[]
  internalDependencies(pkg: string): string[]
  hasSourceTree(pkg: WorkspacePackage): boolean
  workspaceEdges(): ReadonlyMap<string, readonly string[]>
  targetsOf(specifier: string): string | undefined
  workspaceDependencyCycles(): string[][]
  sourceFiles(...roots: readonly (string | SourceFilesOptions)[]): string[]
  cssImportSpecifiers(source: string): string[]
}

function toRootRelative(root: string, file: string): string {
  return relative(root, resolve(REPO_ROOT, file)).split(sep).join('/')
}

function collectWorkspacePackages(root: string): WorkspacePackage[] {
  return ['apps', 'packages', 'tools']
    .flatMap((tree) => walkFiles(join(root, tree), { extensions: null, ignore: WORKSPACE_WALK_IGNORE_DIRS }))
    .filter((file) => file.endsWith('/package.json'))
    .map((file) => {
      const manifest = testFixture<{ name: string }>(JSON.parse(readFileSync(resolve(REPO_ROOT, file), 'utf8')))
      return { name: manifest.name, dir: toRootRelative(root, file).slice(0, -'/package.json'.length) }
    })
    .sort((a, b) => a.dir.localeCompare(b.dir))
}

function canonicalCycle(loop: string[]): string[] {
  const start = loop.indexOf([...loop].sort()[0])
  const rotated = loop.slice(start).concat(loop.slice(0, start))
  rotated.push(rotated[0])
  return rotated
}

export function createWorkspaceModel(root: string): WorkspaceModel {
  const packages = collectWorkspacePackages(root)
  const scopes = packages.map((pkg) => pkg.name)
  const manifests = new Map<string, PackageManifest>()

  const manifestAt = (dir: string): PackageManifest => {
    const cached = manifests.get(dir)
    if (cached !== undefined) {
      return cached
    }
    const manifest = testFixture<PackageManifest>(JSON.parse(readFileSync(join(root, dir, 'package.json'), 'utf8')))
    manifests.set(dir, manifest)
    return manifest
  }
  const dirOf = (pkg: string): string => packages.find((entry) => entry.name === pkg)!.dir
  const packageOf = (file: string): WorkspacePackage | null =>
    packages.find((pkg) => file === pkg.dir || file.startsWith(`${pkg.dir}/`)) ?? null
  const declaredDependencies = (pkg: string, kinds: readonly DependencyKind[] = DEPENDENCY_KINDS): string[] => {
    const manifest = manifestAt(dirOf(pkg))
    const declared = new Set<string>()
    for (const kind of kinds) {
      for (const dep of Object.keys(manifest[kind] ?? {})) {
        declared.add(dep)
      }
    }
    return [...declared]
  }
  const internalDependencies = (pkg: string): string[] =>
    declaredDependencies(pkg).filter((dep) => dep.startsWith('@kobato/') || scopes.includes(dep))
  const workspaceEdges = (): ReadonlyMap<string, readonly string[]> => {
    const edges = new Map<string, readonly string[]>()
    for (const pkg of packages) {
      const targets = new Set<string>()
      for (const dep of declaredDependencies(pkg.name)) {
        if (dep !== pkg.name && scopes.includes(dep)) {
          targets.add(dep)
        }
      }
      edges.set(pkg.name, [...targets].sort())
    }
    return edges
  }
  const workspaceDependencyCycles = (): string[][] => {
    const edges = workspaceEdges()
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
      for (const dep of edges.get(pkg) ?? []) {
        visit(dep, deeper)
      }
      state.set(pkg, 'done')
    }
    for (const pkg of packages) {
      visit(pkg.name, [])
    }
    return cycles
  }
  const sourceFiles = (...args: readonly (string | SourceFilesOptions)[]): string[] => {
    const options = args.find((arg): arg is SourceFilesOptions => typeof arg === 'object')
    const trees = args.filter((arg): arg is string => typeof arg === 'string')
    return trees
      .flatMap((tree) =>
        walkFiles(join(root, tree), {
          extensions: options?.extensions,
          ignore: MONOREPO_WALK_IGNORE_DIRS,
          missing: 'skip',
        }),
      )
      .map((file) => toRootRelative(root, file))
      .sort()
  }

  return {
    packages,
    scopes,
    packageOf,
    packageDirOf: (file) => packageOf(file)?.dir ?? null,
    exportsOf: (dir) => manifestAt(dir).exports ?? {},
    manifestOf: (dir) => manifestAt(dir),
    declaredDependencies,
    internalDependencies,
    hasSourceTree: (pkg) => existsSync(join(root, pkg.dir, 'src')),
    workspaceEdges,
    targetsOf: (specifier) => scopes.find((scope) => specifier === scope || specifier.startsWith(`${scope}/`)),
    workspaceDependencyCycles,
    sourceFiles,
    cssImportSpecifiers: (source) => {
      const specifiers: string[] = []
      for (const match of source.matchAll(/@import\s+['"]([^'"]+)['"]/g)) {
        specifiers.push(match[1])
      }
      return specifiers
    },
  }
}

export interface AuditedEdgeDiff {
  readonly unexpected: Array<{ key: string; sites: readonly string[] }>
  readonly stale: Array<{ from: string; to: string }>
}

export function diffAuditedEdges(
  actual: ReadonlyMap<string, readonly string[]>,
  allowlist: Record<string, readonly string[]>,
  keyOf: (from: string, to: string) => string,
): AuditedEdgeDiff {
  const allowlisted = new Set(
    Object.entries(allowlist).flatMap(([from, targets]) => targets.map((to) => keyOf(from, to))),
  )
  const unexpected: AuditedEdgeDiff['unexpected'] = []
  for (const [key, sites] of [...actual.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (!allowlisted.has(key)) {
      unexpected.push({ key, sites })
    }
  }
  const stale: AuditedEdgeDiff['stale'] = []
  for (const [from, targets] of Object.entries(allowlist)) {
    for (const to of targets) {
      if (!actual.has(keyOf(from, to))) {
        stale.push({ from, to })
      }
    }
  }
  return { unexpected, stale }
}
