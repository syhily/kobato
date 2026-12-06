import { testProject } from '@kobato/test/projects/test-project'
import { REPO_ROOT } from '@kobato/test/repo-root'
import path from 'node:path'
import svgr from 'vite-plugin-svgr'

const NODE_SETUP = path.resolve(REPO_ROOT, 'tools/test/src/setup/node.ts')
const UNIT_SETUP = path.resolve(REPO_ROOT, 'apps/kobato/tests/utils/setup/unit.ts')
const IT_SETUP = path.resolve(REPO_ROOT, 'apps/kobato/tests/utils/setup/it.ts')
const SNAPS_SETUP = path.resolve(REPO_ROOT, 'apps/kobato/tests/utils/setup/snaps.ts')
const TZ_TEST = 'apps/kobato/tests/unit/ui/analytics/time-labels.test.ts'

export const kobatoAppProjects = [
  testProject({
    name: 'app-arch',
    include: ['apps/kobato/tests/arch/**/*.test.{ts,tsx}'],
    setupFiles: [NODE_SETUP],
  }),
  testProject({
    name: 'app-unit',
    plugins: [svgr()],
    pool: 'vmThreads',
    include: ['apps/kobato/tests/unit/**/*.test.{ts,tsx}'],
    exclude: ['apps/kobato/tests/unit/**/*.duckdb.test.{ts,tsx}', TZ_TEST],
    setupFiles: [UNIT_SETUP],
  }),
  testProject({
    name: 'app-it',
    isolate: true,
    include: ['apps/kobato/tests/it/**/*.test.{ts,tsx}'],
    exclude: ['apps/kobato/tests/it/**/*.duckdb.test.{ts,tsx}'],
    setupFiles: [IT_SETUP],
    testTimeout: 30_000,
    hookTimeout: 120_000,
  }),
  testProject({
    name: 'app-duckdb',
    isolate: true,
    include: ['apps/kobato/tests/it/**/*.duckdb.test.{ts,tsx}'],
    setupFiles: [IT_SETUP],
    testTimeout: 30_000,
    hookTimeout: 120_000,
  }),
  testProject({
    name: 'app-tz-unit',
    pool: 'forks',
    environment: 'happy-dom',
    setupFiles: [UNIT_SETUP],
    include: [TZ_TEST],
  }),
  testProject({
    name: 'app-snaps',
    plugins: [svgr()],
    pool: 'vmThreads',
    include: ['apps/kobato/tests/snaps/**/*.test.{ts,tsx}'],
    setupFiles: [SNAPS_SETUP],
  }),
]
