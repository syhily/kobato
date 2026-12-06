import type { Dirent } from 'node:fs'

import { REPO_ROOT } from '@kobato/test/repo-root'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, isAbsolute, join, relative, sep } from 'node:path'
import { expect } from 'vitest'

const DEFAULT_EXTENSIONS: readonly string[] = ['.ts', '.tsx', '.mts']

interface WalkOptions {
  readonly extensions?: readonly string[] | null
  readonly ignore?: ReadonlySet<string>
  readonly missing?: 'skip'
}

interface ListDirectoriesOptions {
  readonly ignore?: ReadonlySet<string>
  readonly missing?: 'skip'
}

interface AuditedEdgeDiff {
  readonly unexpected: Array<{ key: string; sites: readonly string[] }>
  readonly stale: Array<{ from: string; to: string }>
}

export function stripComments(source: string): string {
  return source.replace(/(?:^|(?<=[\s;{}(]))\/\*[\s\S]*?\*\//g, '').replace(/(?:^|(?<=[\s;{}(]))\/\/.*$/gm, '')
}

export function importSpecifiers(source: string): string[] {
  const specifiers: string[] = []
  const specifierRe = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+|\bvi\.mock\(\s*)['"]([^'"]+)['"]/g
  for (const match of source.matchAll(specifierRe)) {
    specifiers.push(match[1])
  }
  return specifiers
}

export function readRaw(relPath: string): string {
  return readFileSync(join(REPO_ROOT, relPath), 'utf8')
}

export function readSource(relPath: string): string {
  return stripComments(readRaw(relPath))
}

export function countOccurrences(source: string, needle: string): number {
  return source.split(needle).length - 1
}

export function pathExists(relPath: string): boolean {
  return statSync(join(REPO_ROOT, relPath), { throwIfNoEntry: false }) !== undefined
}

export function expectLivePaths(paths: readonly string[], what: string): void {
  const missing = paths.filter((path) => !pathExists(path))
  expect(
    missing,
    `${what}: these paths are gone from the repository — drop the stale row${missing.length === 1 ? '' : 's'}`,
  ).toEqual([])
}

export function walkFiles(root: string, options: WalkOptions = {}): string[] {
  const extensions = options.extensions === undefined ? DEFAULT_EXTENSIONS : options.extensions
  const absolute = isAbsolute(root) ? root : join(REPO_ROOT, root)
  const files: string[] = []
  const visit = (dir: string): void => {
    let entries: Dirent[]
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch (error) {
      if (options.missing !== 'skip') {
        throw error
      }
      return
    }
    for (const entry of entries) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (options.ignore?.has(entry.name)) {
          continue
        }
        visit(full)
      } else if (
        entry.isFile() &&
        (extensions === null || extensions.some((extension) => entry.name.endsWith(extension)))
      ) {
        files.push(full)
      }
    }
  }
  const stats = statSync(absolute, { throwIfNoEntry: false })
  if (stats === undefined) {
    if (options.missing === 'skip') {
      return []
    }
    throw new Error(`walkFiles expected an existing root: ${root}`)
  }
  if (stats.isFile()) {
    if (extensions === null || extensions.some((extension) => basename(absolute).endsWith(extension))) {
      files.push(absolute)
    }
  } else {
    visit(absolute)
  }
  return files.map((file) => relative(REPO_ROOT, file).split(sep).join('/')).sort()
}

export function listDirectories(root: string, options: ListDirectoriesOptions = {}): string[] {
  const absolute = isAbsolute(root) ? root : join(REPO_ROOT, root)
  const directories: string[] = []
  const visit = (dir: string): void => {
    let entries: Dirent[]
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch (error) {
      if (options.missing !== 'skip') {
        throw error
      }
      return
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || options.ignore?.has(entry.name)) {
        continue
      }
      const full = join(dir, entry.name)
      directories.push(full)
      visit(full)
    }
  }
  const stats = statSync(absolute, { throwIfNoEntry: false })
  if (stats === undefined) {
    if (options.missing === 'skip') {
      return []
    }
    throw new Error(`listDirectories expected an existing root: ${root}`)
  }
  if (stats.isFile()) {
    throw new Error(`listDirectories expected a directory root: ${root}`)
  }
  visit(absolute)
  return directories.map((file) => relative(REPO_ROOT, file).split(sep).join('/')).sort()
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
