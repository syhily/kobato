import { isoProject, isoTestGlob } from '@kobato/test/projects/iso-project'
import { testProject } from '@kobato/test/projects/test-project'
import { REPO_ROOT } from '@kobato/test/repo-root'
import path from 'node:path'

const UNIT_TREE = 'packages/server/tests/unit'
const IT_TREE = 'packages/server/tests/it'
const UNIT_SETUP = path.resolve(REPO_ROOT, 'packages/server/tests/utils/setup/unit.ts')
const IT_SETUP = path.resolve(REPO_ROOT, 'packages/server/tests/utils/setup/it.ts')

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
    exclude: [`${IT_TREE}/**/*.duckdb.test.{ts,tsx}`, isoTestGlob(IT_TREE)],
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
]
