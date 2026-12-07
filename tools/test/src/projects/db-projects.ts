import { isoProject, isoTestGlob } from '@kobato/test/projects/iso-project'
import { testProject } from '@kobato/test/projects/test-project'
import { REPO_ROOT } from '@kobato/test/repo-root'
import path from 'node:path'

const UNIT_TREE = 'packages/db/tests/unit'
const IT_TREE = 'packages/db/tests/it'
const SETUP = path.resolve(REPO_ROOT, 'packages/db/tests/utils/setup/db.ts')

export const dbProjects = [
  testProject({
    name: 'db-unit',
    include: [`${UNIT_TREE}/**/*.test.{ts,tsx}`],
    exclude: [`${UNIT_TREE}/**/*.duckdb.test.{ts,tsx}`, isoTestGlob(UNIT_TREE)],
    setupFiles: [SETUP],
  }),
  isoProject({ name: 'db-iso-unit', tree: UNIT_TREE, setupFiles: [SETUP] }),
  testProject({
    name: 'db-it',
    include: [`${IT_TREE}/**/*.test.{ts,tsx}`],
    exclude: [`${IT_TREE}/**/*.duckdb.test.{ts,tsx}`],
    setupFiles: [SETUP],
    testTimeout: 30_000,
    hookTimeout: 120_000,
  }),
  testProject({
    name: 'db-duckdb',
    include: [`${IT_TREE}/**/*.duckdb.test.{ts,tsx}`],
    setupFiles: [SETUP],
    testTimeout: 30_000,
    hookTimeout: 120_000,
  }),
]
