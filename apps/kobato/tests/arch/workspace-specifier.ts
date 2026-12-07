import type { ExportTarget } from '@tests/arch/repo-graph'
import type { ImportOccurrence } from '@tests/arch/repo-imports'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { readRaw } from '@tests/arch/repo-files'
import { createWorkspaceModel } from '@tests/arch/repo-graph'
import { importDeclarations } from '@tests/arch/repo-imports'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'

const model = createWorkspaceModel(REPO_ROOT)

const REPO_PACKAGES = model.packages

export const ASSET_SPECIFIER = /\.(?:css|svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|json|txt|md)(?:\?.*)?$/

const TYPE_CONDITIONS = ['types', 'import', 'default'] as const

const NODE_CONDITIONS = ['node', 'import', 'default'] as const

const PROBE_EXTENSIONS = ['', '.ts', '.tsx', '.mts', '.json', '.d.ts']

const PROBE_INDEXES = ['index.ts', 'index.tsx']

interface Pattern {
  readonly prefix: string
  readonly suffix: string
}

interface ExportPattern extends Pattern {
  readonly target: ExportTarget
}

interface PathRow extends Pattern {
  readonly exact: boolean
  readonly targets: readonly string[]
}

interface PackageExports {
  readonly exact: ReadonlyMap<string, ExportTarget>
  readonly patterns: readonly ExportPattern[]
}

function splitPattern(key: string): Pattern {
  const star = key.indexOf('*')
  return { prefix: key.slice(0, star), suffix: key.slice(star + 1) }
}

const DIRECTORY_LISTINGS = new Map<string, ReadonlySet<string> | null>()

function directoryListing(dir: string): ReadonlySet<string> | null {
  const cached = DIRECTORY_LISTINGS.get(dir)
  if (cached !== undefined) {
    return cached
  }
  let names: ReadonlySet<string> | null = null
  try {
    names = new Set(readdirSync(dir))
  } catch {
    names = null
  }
  DIRECTORY_LISTINGS.set(dir, names)
  return names
}

function isFile(path: string): boolean {
  const names = directoryListing(dirname(path))
  if (names === null || !names.has(basename(path))) {
    return false
  }
  return statSync(path).isFile()
}

function probe(path: string): string | null {
  for (const extension of PROBE_EXTENSIONS) {
    const candidate = extension === '' ? path : `${path}${extension}`
    if (isFile(candidate)) {
      return candidate
    }
  }
  for (const index of PROBE_INDEXES) {
    const candidate = join(path, index)
    if (isFile(candidate)) {
      return candidate
    }
  }
  return null
}

function readExports(dir: string): PackageExports {
  const exact = new Map<string, ExportTarget>()
  const patterns: ExportPattern[] = []
  for (const [key, target] of Object.entries(model.exportsOf(dir))) {
    if (key.includes('*')) {
      patterns.push({ ...splitPattern(key), target })
    } else {
      exact.set(key, target)
    }
  }
  return { exact, patterns }
}

const PACKAGE_EXPORTS = new Map<string, PackageExports>(REPO_PACKAGES.map((pkg) => [pkg.name, readExports(pkg.dir)]))

function isExportRecord(target: ExportTarget): target is { readonly [condition: string]: ExportTarget } {
  return typeof target !== 'string' && !Array.isArray(target)
}

function conditionTargets(target: ExportTarget, conditions: readonly string[]): readonly string[] {
  if (typeof target === 'string') {
    return [target]
  }
  if (isExportRecord(target)) {
    for (const condition of conditions) {
      if (condition in target) {
        return conditionTargets(target[condition]!, conditions)
      }
    }
    return []
  }
  return target.flatMap((entry) => conditionTargets(entry, conditions))
}

interface ExportMatch {
  readonly dir: string
  readonly target: ExportTarget
  readonly captured: string
}

function matchExport(specifier: string): ExportMatch | null {
  const pkg = REPO_PACKAGES.find((entry) => entry.name === specifier || specifier.startsWith(`${entry.name}/`))
  if (pkg === undefined) {
    return null
  }
  const exports = PACKAGE_EXPORTS.get(pkg.name)!
  const rest = specifier.slice(pkg.name.length + 1)
  const key = rest === '' ? '.' : `./${rest}`
  const pattern = bestPattern(exports.patterns, key)
  const target = exports.exact.get(key) ?? pattern?.target
  if (target === undefined) {
    return null
  }
  return { dir: pkg.dir, target, captured: pattern === null ? '' : matches(pattern, key)! }
}

const tsconfigPaths = new Map<string, readonly PathRow[] | null>()

function pathRows(directory: string): readonly PathRow[] | null {
  const cached = tsconfigPaths.get(directory)
  if (cached !== undefined) {
    return cached
  }
  if (!directory.startsWith(REPO_ROOT)) {
    return null
  }
  const config = join(directory, 'tsconfig.json')
  let rows: readonly PathRow[] | null = null
  if (isFile(config)) {
    const parsed = unsafeCast<{
      compilerOptions?: { paths?: Record<string, string[]> }
    }>(JSON.parse(readFileSync(config, 'utf8')))
    rows = Object.entries(parsed.compilerOptions?.paths ?? {}).map(([alias, targets]) => {
      const star = alias.indexOf('*')
      return {
        prefix: star === -1 ? alias : alias.slice(0, star),
        suffix: star === -1 ? '' : alias.slice(star + 1),
        exact: star === -1,
        targets,
      }
    })
  }
  tsconfigPaths.set(directory, rows)
  return rows
}

function matches(pattern: Pattern, specifier: string): string | null {
  if (!specifier.startsWith(pattern.prefix) || !specifier.endsWith(pattern.suffix)) {
    return null
  }
  return specifier.slice(pattern.prefix.length, specifier.length - pattern.suffix.length)
}

function moreSpecific(candidate: Pattern, best: Pattern | null): boolean {
  return (
    best === null ||
    candidate.prefix.length > best.prefix.length ||
    (candidate.prefix.length === best.prefix.length && candidate.suffix.length > best.suffix.length)
  )
}

function bestPattern<T extends Pattern>(patterns: readonly T[], specifier: string): T | null {
  let best: T | null = null
  for (const pattern of patterns) {
    if (matches(pattern, specifier) !== null && moreSpecific(pattern, best)) {
      best = pattern
    }
  }
  return best
}

export function isWorkspaceSpecifier(specifier: string): boolean {
  return specifier.startsWith('@kobato/') || specifier.startsWith('@/') || specifier.startsWith('@tests/')
}

export function resolveWorkspaceSpecifier(fromFile: string, specifier: string): string | null {
  if (specifier.startsWith('.')) {
    return probe(resolve(dirname(fromFile), specifier))
  }
  if (specifier.startsWith('@/') || specifier.startsWith('@tests/')) {
    let directory = dirname(fromFile)
    while (directory.startsWith(REPO_ROOT)) {
      const rows = pathRows(directory)
      if (rows !== null) {
        const row =
          rows.find((entry) => entry.exact && entry.prefix === specifier) ??
          bestPattern(
            rows.filter((entry) => !entry.exact),
            specifier,
          )
        if (row === undefined || row === null) {
          return null
        }
        const captured = specifier.slice(row.prefix.length, specifier.length - row.suffix.length)
        for (const target of row.targets) {
          const hit = probe(resolve(directory, target.replace('*', captured)))
          if (hit !== null) {
            return hit
          }
        }
        return null
      }
      const parent = dirname(directory)
      if (parent === directory) {
        return null
      }
      directory = parent
    }
    return null
  }
  if (!specifier.startsWith('@kobato/')) {
    return null
  }
  const match = matchExport(specifier)
  if (match === null) {
    return null
  }
  for (const candidate of conditionTargets(match.target, TYPE_CONDITIONS)) {
    const hit = resolve(REPO_ROOT, match.dir, candidate.replace('*', match.captured))
    if (isFile(hit)) {
      return hit
    }
  }
  return null
}

export function resolveWorkspaceSpecifierForNode(specifier: string): string | null {
  const match = matchExport(specifier)
  if (match === null) {
    return null
  }
  for (const candidate of conditionTargets(match.target, NODE_CONDITIONS)) {
    const hit = resolve(REPO_ROOT, match.dir, candidate.replace('*', match.captured))
    if (isFile(hit)) {
      return hit
    }
  }
  return null
}

export interface ImportClosureOptions {
  readonly follow: (occurrence: ImportOccurrence) => boolean
  readonly resolve?: (fromFile: string, specifier: string) => string | null
}

export function resolveImport(fromFile: string, specifier: string): string | null {
  const resolved = resolveWorkspaceSpecifier(join(REPO_ROOT, fromFile), specifier)
  if (resolved === null) {
    return null
  }
  return relative(REPO_ROOT, resolved).split(sep).join('/')
}

export function importClosure(entries: readonly string[], options: ImportClosureOptions): ReadonlyMap<string, string> {
  const resolve = options.resolve ?? resolveImport
  const reached = new Map<string, string>()
  const queue = [...entries]
  for (let i = 0; i < queue.length; i += 1) {
    const file = queue[i]!
    if (reached.has(file)) {
      continue
    }
    const source = readRaw(file)
    reached.set(file, source)
    for (const occurrence of importDeclarations(source)) {
      if (!options.follow(occurrence)) {
        continue
      }
      const target = resolve(file, occurrence.specifier)
      if (target !== null && !reached.has(target)) {
        queue.push(target)
      }
    }
  }
  return reached
}
