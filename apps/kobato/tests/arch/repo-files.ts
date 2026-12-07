import type { Dirent } from 'node:fs'

import { REPO_ROOT } from '@kobato/test/repo-root'
import { stripComments } from '@tests/arch/repo-comments'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, isAbsolute, join, relative, sep } from 'node:path'
import { expect } from 'vitest'

const DEFAULT_EXTENSIONS: readonly string[] = ['.ts', '.tsx', '.mts']

interface WalkOptions {
  readonly extensions?: readonly string[] | null
  readonly filter?: (file: string) => boolean
  readonly ignore?: ReadonlySet<string>
  readonly missing?: 'skip'
}

interface ListDirectoriesOptions {
  readonly ignore?: ReadonlySet<string>
  readonly missing?: 'skip'
}

export interface StrippedSource {
  readonly mtimeMs: number
  readonly size: number
  readonly source: string
}

export function readRaw(relPath: string): string {
  return readFileSync(join(REPO_ROOT, relPath), 'utf8')
}

const strippedSources = new Map<string, StrippedSource>()

function strippedSource(relPath: string): StrippedSource {
  const stats = statSync(join(REPO_ROOT, relPath), { throwIfNoEntry: false })
  const mtimeMs = stats?.mtimeMs ?? 0
  const size = stats?.size ?? 0
  const cached = strippedSources.get(relPath)
  if (cached?.mtimeMs === mtimeMs && cached?.size === size) {
    return cached
  }
  const source = stripComments(readRaw(relPath))
  const stamped: StrippedSource = { mtimeMs, size, source }
  strippedSources.set(relPath, stamped)
  return stamped
}

export function readSource(relPath: string): string {
  return strippedSource(relPath).source
}

export function readStrippedSource(relPath: string): StrippedSource {
  return strippedSource(relPath)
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

export const VCS_IGNORE_DIRS: ReadonlySet<string> = new Set(['node_modules', '.git'])

export const BUILD_IGNORE_DIRS: ReadonlySet<string> = new Set(['build', 'dist'])

export const GENERATED_IGNORE_DIRS: ReadonlySet<string> = new Set(['.react-router'])

export const COVERAGE_IGNORE_DIRS: ReadonlySet<string> = new Set(['coverage', 'tmp'])

function unionIgnoreDirs(...parts: readonly (ReadonlySet<string> | readonly string[])[]): ReadonlySet<string> {
  const names = new Set<string>()
  for (const part of parts) {
    for (const name of part) {
      names.add(name)
    }
  }
  return names
}

export const REPOSITORY_WALK_IGNORE_DIRS: ReadonlySet<string> = unionIgnoreDirs(VCS_IGNORE_DIRS, GENERATED_IGNORE_DIRS)

export const WORKSPACE_WALK_IGNORE_DIRS: ReadonlySet<string> = unionIgnoreDirs(
  VCS_IGNORE_DIRS,
  BUILD_IGNORE_DIRS,
  GENERATED_IGNORE_DIRS,
)

export const INSTRUCTION_WALK_IGNORE_DIRS: ReadonlySet<string> = unionIgnoreDirs(VCS_IGNORE_DIRS, BUILD_IGNORE_DIRS)

export const PRODUCTION_WALK_IGNORE_DIRS: ReadonlySet<string> = unionIgnoreDirs(
  ['node_modules'],
  BUILD_IGNORE_DIRS,
  COVERAGE_IGNORE_DIRS,
  GENERATED_IGNORE_DIRS,
)

export const SRC_WALK_IGNORE_DIRS: ReadonlySet<string> = unionIgnoreDirs(
  VCS_IGNORE_DIRS,
  BUILD_IGNORE_DIRS,
  ['.react-router', '.source', '.vite'],
  ['.cache', 'target', 'dist-sea'],
  COVERAGE_IGNORE_DIRS,
)

export const MONOREPO_WALK_IGNORE_DIRS: ReadonlySet<string> = unionIgnoreDirs(
  VCS_IGNORE_DIRS,
  BUILD_IGNORE_DIRS,
  ['.react-router', '.source', '.vite', '.next', '.vite-hooks'],
  ['.cache', '.turbo'],
  COVERAGE_IGNORE_DIRS,
  ['.worktrees', '.idea', '.history'],
)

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
  return files
    .map((file) => relative(REPO_ROOT, file).split(sep).join('/'))
    .filter((file) => options.filter?.(file) ?? true)
    .sort()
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
