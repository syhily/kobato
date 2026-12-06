import { testProject } from '@kobato/test/projects/test-project'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { routeWarmupScriptStubPlugin } from '@kobato/test/virtual-modules'
import path from 'node:path'
import svgr from 'vite-plugin-svgr'

const UNIT_SETUP = path.resolve(REPO_ROOT, 'apps/sayaka/tests/utils/setup/unit.ts')
const IT_SETUP = path.resolve(REPO_ROOT, 'apps/sayaka/tests/utils/setup/it.ts')
const SNAPS_SETUP = path.resolve(REPO_ROOT, 'apps/sayaka/tests/utils/setup/snaps.ts')

export const sayakaAppProjects = [
  testProject({
    name: 'sayaka-unit',
    plugins: [routeWarmupScriptStubPlugin(), svgr()],
    pool: 'vmThreads',
    environment: 'happy-dom',
    include: ['apps/sayaka/tests/unit/**/*.test.{ts,tsx}', 'apps/sayaka/tests/arch/**/*.test.{ts,tsx}'],
    setupFiles: [UNIT_SETUP],
  }),
  testProject({
    name: 'sayaka-it',
    plugins: [routeWarmupScriptStubPlugin()],
    include: ['apps/sayaka/tests/it/**/*.test.{ts,tsx}'],
    setupFiles: [IT_SETUP],
    testTimeout: 30_000,
    hookTimeout: 120_000,
  }),
  testProject({
    name: 'sayaka-snaps',
    plugins: [routeWarmupScriptStubPlugin(), svgr()],
    pool: 'vmThreads',
    environment: 'happy-dom',
    include: ['apps/sayaka/tests/snaps/**/*.test.{ts,tsx}'],
    setupFiles: [SNAPS_SETUP],
  }),
]
