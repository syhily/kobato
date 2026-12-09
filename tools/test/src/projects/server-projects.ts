import { isoProject, isoTestGlob } from '@kobato/test/projects/iso-project'
import { testProject } from '@kobato/test/projects/test-project'
import { REPO_ROOT } from '@kobato/test/repo-root'
import path from 'node:path'

const UNIT_TREE = 'packages/server/tests/unit'
const IT_TREE = 'packages/server/tests/it'
const UNIT_SETUP = path.resolve(REPO_ROOT, 'packages/server/tests/utils/setup/unit.ts')
const IT_SETUP = path.resolve(REPO_ROOT, 'packages/server/tests/utils/setup/it.ts')
const MEMORY_SETUP = path.resolve(REPO_ROOT, 'packages/server/tests/utils/setup/memory.ts')
const MEMORY_TEST_GLOB = `${IT_TREE}/**/*.memory.test.{ts,tsx}`

export const serverProjects = [
  testProject({
    name: 'server-unit',
    pool: 'vmThreads',
    include: [`${UNIT_TREE}/**/*.test.{ts,tsx}`],
    exclude: [`${UNIT_TREE}/**/*.duckdb.test.{ts,tsx}`, isoTestGlob(UNIT_TREE)],
    setupFiles: [UNIT_SETUP],
  }),
  isoProject({ name: 'server-iso-unit', tree: UNIT_TREE, setupFiles: [UNIT_SETUP] }),
  testProject({
    name: 'server-it',
    pool: 'vmThreads',
    include: [`${IT_TREE}/**/*.test.{ts,tsx}`],
    exclude: [`${IT_TREE}/**/*.duckdb.test.{ts,tsx}`, isoTestGlob(IT_TREE), MEMORY_TEST_GLOB],
    setupFiles: [IT_SETUP],
    testTimeout: 30_000,
    hookTimeout: 120_000,
  }),
  isoProject({
    name: 'server-iso-it',
    tree: IT_TREE,
    setupFiles: [IT_SETUP],
    testTimeout: 30_000,
    hookTimeout: 120_000,
  }),
  testProject({
    name: 'server-duckdb',
    include: [`${IT_TREE}/**/*.duckdb.test.{ts,tsx}`],
    setupFiles: [IT_SETUP],
    testTimeout: 30_000,
    hookTimeout: 120_000,
  }),
  testProject({
    name: 'server-memory-it',
    pool: 'forks',
    isolate: true,
    execArgv: ['--expose-gc'],
    fileParallelism: false,
    include: [MEMORY_TEST_GLOB],
    setupFiles: [MEMORY_SETUP],
    testTimeout: 120_000,
    hookTimeout: 120_000,
  }),
]
