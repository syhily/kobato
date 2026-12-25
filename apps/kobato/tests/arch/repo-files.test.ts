import { REPO_ROOT } from '@kobato/test/repo-root'
import {
  countOccurrences,
  expectLivePaths,
  listDirectories,
  pathExists,
  readRaw,
  readSource,
  walkFiles,
} from '@tests/arch/repo-files'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, sep } from 'node:path'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

let tempRoot: string

const repoRelative = (full: string): string => relative(REPO_ROOT, full).replaceAll(sep, '/')

beforeEach(() => {
  tempRoot = mkdtempSync(join(tmpdir(), 'repo-files-'))
  const write = (rel: string, content: string): void => {
    const full = join(tempRoot, rel)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, content)
  }
  write('a.ts', 'const a = 1 // note\n')
  write('b.tsx', 'export const b = 2\n')
  write('c.mts', 'export const c = 3\n')
  write('d.css', '.a { color: red }\n')
  write('e.json', '{}\n')
  write('sub/f.ts', 'export const f = 4\n')
  write('sub/deeper/g.txt', 'g\n')
  write('skip/g.ts', 'export const g = 5\n')
  mkdirSync(join(tempRoot, 'empty'))
})

afterAll(() => {
  rmSync(tempRoot, { recursive: true, force: true })
})

describe('repo-files', () => {
  it('walks the default extensions over an absolute root, sorted and repository-relative', () => {
    const expected = ['a.ts', 'b.tsx', 'c.mts', 'skip/g.ts', 'sub/f.ts'].map((rel) => repoRelative(join(tempRoot, rel)))
    expect(walkFiles(tempRoot)).toEqual(expected)
  })

  it('walks every file when extensions is null', () => {
    const expected = ['a.ts', 'b.tsx', 'c.mts', 'd.css', 'e.json', 'skip/g.ts', 'sub/deeper/g.txt', 'sub/f.ts'].map(
      (rel) => repoRelative(join(tempRoot, rel)),
    )
    expect(walkFiles(tempRoot, { extensions: null })).toEqual(expected)
  })

  it('skips an ignored directory name', () => {
    const expected = ['a.ts', 'b.tsx', 'c.mts', 'sub/f.ts'].map((rel) => repoRelative(join(tempRoot, rel)))
    expect(walkFiles(tempRoot, { ignore: new Set(['skip']) })).toEqual(expected)
  })

  it('applies the filter to every yielded path', () => {
    const expected = ['b.tsx', 'c.mts', 'd.css', 'e.json', 'sub/deeper/g.txt'].map((rel) =>
      repoRelative(join(tempRoot, rel)),
    )
    expect(walkFiles(tempRoot, { extensions: null, filter: (file) => !file.endsWith('.ts') })).toEqual(expected)
  })

  it('supports a .d.ts exclusion filter for source walks', () => {
    const sourceRoot = mkdtempSync(join(tmpdir(), 'repo-files-filter-'))
    try {
      mkdirSync(join(sourceRoot, 'src'), { recursive: true })
      writeFileSync(join(sourceRoot, 'src', 'real.ts'), 'export const real = 1\n')
      writeFileSync(join(sourceRoot, 'src', 'types.d.ts'), 'export type Declared = 1\n')
      expect(walkFiles(sourceRoot, { extensions: ['.ts', '.tsx'], filter: (file) => !file.endsWith('.d.ts') })).toEqual(
        [repoRelative(join(sourceRoot, 'src', 'real.ts'))],
      )
    } finally {
      rmSync(sourceRoot, { recursive: true, force: true })
    }
  })

  it('lists every directory under the root, sorted and repository-relative, empty ones included', () => {
    const expected = ['empty', 'skip', 'sub', 'sub/deeper'].map((rel) => repoRelative(join(tempRoot, rel)))
    expect(listDirectories(tempRoot)).toEqual(expected)
  })

  it('skips an ignored directory and its subtree', () => {
    const expected = ['empty', 'sub', 'sub/deeper'].map((rel) => repoRelative(join(tempRoot, rel)))
    expect(listDirectories(tempRoot, { ignore: new Set(['skip']) })).toEqual(expected)
  })

  it('throws for a missing listDirectories root and yields an empty list with the skip option', () => {
    const missing = join(tempRoot, 'gone')
    expect(() => listDirectories(missing)).toThrow(missing)
    expect(() => listDirectories(missing)).toThrow(/expected an existing root/)
    expect(listDirectories(missing, { missing: 'skip' })).toEqual([])
  })

  it('throws for a file listDirectories root and names it', () => {
    const file = join(tempRoot, 'a.ts')
    expect(() => listDirectories(file)).toThrow(file)
    expect(() => listDirectories(file)).toThrow(/expected a directory root/)
  })

  it('throws for a missing root and names it in the error', () => {
    const missing = join(tempRoot, 'gone')
    expect(() => walkFiles(missing)).toThrow(missing)
    expect(() => walkFiles(missing)).toThrow(/expected an existing root/)
  })

  it('yields an empty list for a missing root with the skip option', () => {
    expect(walkFiles(join(tempRoot, 'gone'), { missing: 'skip' })).toEqual([])
  })

  it('throws when a nested directory cannot be read', () => {
    if (process.platform === 'win32' || process.getuid?.() === 0) {
      return
    }
    const locked = join(tempRoot, 'locked')
    mkdirSync(locked)
    chmodSync(locked, 0o000)
    try {
      expect(() => walkFiles(tempRoot)).toThrow()
    } finally {
      chmodSync(locked, 0o755)
    }
  })

  it('treats a file root as a one-file walk through the extension filter', () => {
    const tsFile = join(tempRoot, 'a.ts')
    const cssFile = join(tempRoot, 'd.css')
    expect(walkFiles(tsFile)).toEqual([repoRelative(tsFile)])
    expect(walkFiles(cssFile)).toEqual([])
    expect(walkFiles(cssFile, { extensions: null })).toEqual([repoRelative(cssFile)])
  })

  it('resolves a repository-relative root against REPO_ROOT', () => {
    const scanned = walkFiles('apps/kobato/tests/arch', { extensions: ['.test.ts'] })
    expect(scanned).toContain('apps/kobato/tests/arch/repo-files.test.ts')
    expect(scanned).not.toContain('apps/kobato/tests/arch/repo-files.ts')
  })

  it('reads raw and stripped sources', () => {
    const rel = repoRelative(join(tempRoot, 'a.ts'))
    expect(readRaw(rel)).toBe('const a = 1 // note\n')
    expect(readSource(rel)).toBe('const a = 1 \n')
  })

  it('reuses a stripped source until the file changes on disk', () => {
    const rel = repoRelative(join(tempRoot, 'cached.ts'))
    writeFileSync(join(tempRoot, 'cached.ts'), 'const a = 1 // note\n')
    expect(readSource(rel)).toBe('const a = 1 \n')
    writeFileSync(join(tempRoot, 'cached.ts'), 'const b = 2 // other note\n\n\n')
    expect(readSource(rel)).toBe('const b = 2 \n\n\n')
    expect(readSource(rel)).toBe(readSource(rel))
  })

  it('counts non-overlapping substring occurrences', () => {
    expect(countOccurrences('a/b/a/b', 'a/b')).toBe(2)
    expect(countOccurrences('aaa', 'aa')).toBe(1)
    expect(countOccurrences('abc', 'x')).toBe(0)
  })

  it('reports whether a repository path exists', () => {
    expect(pathExists('package.json')).toBe(true)
    expect(pathExists('apps/kobato/tests/arch/repo-files.ts')).toBe(true)
    expect(pathExists('gone/never-existed.ts')).toBe(false)
  })

  it('reports whether a repository directory exists', () => {
    expect(pathExists('apps/kobato/tests/arch')).toBe(true)
    expect(pathExists('apps/kobato/tests/arch/repo-files.ts/inner')).toBe(false)
  })

  it('asserts every listed repository path is live and names the missing ones', () => {
    expect(() => expectLivePaths(['package.json', 'AGENTS.md'], 'the pinned paths')).not.toThrow()
    expect(() => expectLivePaths(['package.json', 'gone/row.ts'], 'the pinned paths')).toThrow(
      /drop the stale row.*gone\/row\.ts/s,
    )
    const twoMissing = () => expectLivePaths(['package.json', 'gone/row-a.ts', 'gone/row-b.ts'], 'the pinned paths')
    expect(twoMissing).toThrow(/gone\/row-a\.ts/)
    expect(twoMissing).toThrow(/gone\/row-b\.ts/)
    expect(() => expectLivePaths([], 'the pinned paths')).not.toThrow()
  })

  it('resolves a repository-relative listDirectories root against REPO_ROOT', () => {
    const scanned = listDirectories('apps/kobato/tests')
    expect(scanned).toContain('apps/kobato/tests/arch')
    expect(scanned).toContain('apps/kobato/tests/utils')
    expect(scanned).not.toContain('apps/kobato/tests')
  })
})
