import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { demoUnitProject } from '@kobato/test/projects/demo-unit'
import { documentUnitProject } from '@kobato/test/projects/document-unit'
import { inklingUnitProject } from '@kobato/test/projects/inkling-unit'
import {
  allTestProjects,
  demoUnitConfigPath,
  documentUnitConfigPath,
  inklingUnitConfigPath,
} from '@kobato/test/projects/registry'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { vitestTestBase } from '@kobato/test/vitest.base'
import { expectLivePaths, pathExists, walkFiles } from '@tests/arch/repo-files'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SOURCE_EXTENSIONS: readonly string[] = ['.ts', '.tsx', '.js', '.jsx']
const SPEC_EXTENSIONS: readonly string[] = [
  '.test.ts',
  '.test.tsx',
  '.test.js',
  '.test.jsx',
  '.spec.ts',
  '.spec.tsx',
  '.spec.js',
  '.spec.jsx',
]

type InlineProject = {
  test?: {
    name?: string
    include?: string[]
    exclude?: string[]
    isolate?: boolean
    maxWorkers?: number
    pool?: string
  }
}

type ConfigPathProject = {
  include: readonly string[]
  name: string
  pool: string
}

const PINNED_INLINE_PROJECT_NAMES = [
  'db-unit',
  'db-it',
  'db-duckdb',
  'server-unit',
  'server-it',
  'server-duckdb',
  'server-memory-it',
  'api-unit',
  'api-snaps',
  'sdk-unit',
  'sdk-web-unit',
  'app-arch',
  'app-unit',
  'app-it',
  'app-duckdb',
  'app-snaps',
  'sayaka-unit',
  'sayaka-it',
  'sayaka-snaps',
  'pack-unit',
  'warmup-unit',
] as const

const PINNED_CONFIG_PATH_ENTRIES = [documentUnitConfigPath, inklingUnitConfigPath, demoUnitConfigPath] as const

const OUT_OF_DEFAULT_TEST_TREES = [
  'apps/kobato/tests/e2e',
  'apps/kobato/tests/browser',
  'apps/sayaka/tests/e2e',
  'apps/sayaka/tests/browser',
] as const

const SKIPPED_TREE_DIRS = new Set(['e2e', 'browser'])
const WORKSPACE_BASES = ['apps', 'packages', 'tools'] as const

function inlineProjects(): InlineProject[] {
  return testFixture<InlineProject[]>(allTestProjects.filter((entry) => typeof entry !== 'string'))
}

function configPathEntries(): string[] {
  return allTestProjects.filter((entry) => typeof entry === 'string')
}

function patternMatches(pattern: string, file: string): boolean {
  if (!pattern.includes('*')) {
    return pattern === file
  }
  const match = /^(.*)\/\*\*\/([^/]+)$/.exec(pattern)
  if (!match) {
    throw new Error(`unsupported project pattern: ${pattern}`)
  }
  const [, dir, name] = match
  const dirRe = new RegExp(`^${dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\*/g, '[^/]*')}/`)
  const dirMatch = dirRe.exec(file)
  if (!dirMatch) {
    return false
  }
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const nameRe = new RegExp(
    `^${escaped.replace(/\\\{([^}]+)\\\}/, (_, alts: string) => `(?:${alts.split(',').join('|')})`).replace(/\\\*/g, '.*')}$`,
  )
  return nameRe.test(file.slice(dirMatch[0].length))
}

function configPathFactories(): InlineProject[] {
  return testFixture<InlineProject[]>([documentUnitProject(), inklingUnitProject([]), demoUnitProject([])])
}

function configPathProjects(): ConfigPathProject[] {
  return configPathFactories().map((project) => ({
    include: project.test?.include ?? [],
    name: project.test?.name ?? '(unnamed)',
    pool: project.test?.pool ?? 'threads',
  }))
}

function projectsMatching(file: string): string[] {
  const names: string[] = []
  for (const project of inlineProjects()) {
    const include = project.test?.include ?? []
    const exclude = (project.test?.exclude ?? []).filter((pattern) => !pattern.startsWith('**/'))
    if (include.some((pattern) => patternMatches(pattern, file)) && !exclude.some((p) => patternMatches(p, file))) {
      names.push(project.test?.name ?? '(unnamed)')
    }
  }
  for (const project of configPathProjects()) {
    if (project.include.some((pattern) => patternMatches(pattern, file))) {
      names.push(project.name)
    }
  }
  return names
}

function liveTree(file: string): boolean {
  const segments = file.split('/')
  return segments.some((segment, index) => SKIPPED_TREE_DIRS.has(segment) && segments[index - 1] === 'tests')
}

function allDiskTestFiles(): string[] {
  const files: string[] = []
  const roots: string[] = []
  for (const base of WORKSPACE_BASES) {
    const baseDir = join(REPO_ROOT, base)
    if (!existsSync(baseDir)) {
      continue
    }
    if (existsSync(join(baseDir, 'package.json'))) {
      roots.push(join(baseDir, 'tests'))
    }
    for (const entry of readdirSync(baseDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === 'node_modules') {
        continue
      }
      roots.push(join(baseDir, entry.name, 'tests'))
    }
  }
  for (const root of roots) {
    files.push(
      ...walkFiles(root, {
        extensions: SOURCE_EXTENSIONS,
        ignore: new Set(['node_modules', '__snapshots__']),
        missing: 'skip',
      }).filter((file) => !liveTree(file)),
    )
  }
  return files.filter((file) => /\.test\.(ts|tsx|js|jsx)$/.test(file)).sort()
}

describe('vitest project registry', () => {
  it('registers exactly the pinned project set, explicitly', () => {
    expect(inlineProjects().map((project) => project.test?.name)).toEqual([...PINNED_INLINE_PROJECT_NAMES])
    expect(configPathEntries()).toEqual([...PINNED_CONFIG_PATH_ENTRIES])
    for (const path of configPathEntries()) {
      expect(pathExists(path), path).toBe(true)
    }
  })

  it('discovers every workspace test file exactly once', () => {
    const files = allDiskTestFiles()
    expect(files.length, 'the workspace disk scan must find test files').toBeGreaterThan(0)
    const unmatched: string[] = []
    const duplicated: string[] = []
    for (const file of files) {
      const matches = projectsMatching(file)
      if (matches.length === 0) {
        unmatched.push(file)
      } else if (matches.length > 1) {
        duplicated.push(`${file}: ${matches.join(', ')}`)
      }
    }
    expect(unmatched).toEqual([])
    expect(duplicated).toEqual([])
  })

  it('every registered project matches at least one test file', () => {
    const files = allDiskTestFiles()
    const names = [...PINNED_INLINE_PROJECT_NAMES, ...configPathProjects().map((project) => project.name)]
    for (const name of names) {
      const matched = files.filter((file) => projectsMatching(file).includes(name))
      expect(matched.length, `project ${name} matches no test file`).toBeGreaterThan(0)
    }
  })

  it('runs every project with isolate: true and no legacy *.iso.test.ts split', () => {
    expect(vitestTestBase.isolate).toBe(true)
    for (const project of inlineProjects()) {
      expect(project.test?.isolate ?? true, project.test?.name).toBe(true)
    }
  })

  it('the e2e and browser trees are registered nowhere', () => {
    expectLivePaths([...OUT_OF_DEFAULT_TEST_TREES], 'OUT_OF_DEFAULT_TEST_TREES')
    for (const tree of OUT_OF_DEFAULT_TEST_TREES) {
      const files = walkFiles(tree, { extensions: SPEC_EXTENSIONS, ignore: new Set(['node_modules']), missing: 'skip' })
      expect(files.length, `${tree} should hold its spec files`).toBeGreaterThan(0)
      for (const file of files) {
        expect(projectsMatching(file), file).toEqual([])
      }
    }
  })
})
