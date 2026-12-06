import { isoProject, isoTestGlob } from '@kobato/test/projects/iso-project'
import { testProject } from '@kobato/test/projects/test-project'
import { REPO_ROOT } from '@kobato/test/repo-root'
import path from 'node:path'

const UNIT_TREE = 'packages/sdk/tests/unit'
const UNIT_SETUP = '@kobato/test/setup/node'
const WEB_TREE = 'packages/sdk/tests/web'
const WEB_SETUP = path.resolve(REPO_ROOT, 'packages/sdk/tests/setup.web.ts')

export const sdkProjects = [
  testProject({
    name: 'sdk-unit',
    include: [`${UNIT_TREE}/**/*.test.{ts,tsx}`],
    exclude: [isoTestGlob(UNIT_TREE)],
    setupFiles: [UNIT_SETUP],
  }),
  isoProject({ name: 'sdk-iso-unit', tree: UNIT_TREE, setupFiles: [UNIT_SETUP] }),
  testProject({
    name: 'sdk-web-unit',
    pool: 'vmThreads',
    environment: 'jsdom',
    setupFiles: [WEB_SETUP],
    inlineDeps: ['@testing-library/jest-dom'],
    include: [`${WEB_TREE}/**/*.test.{ts,tsx}`],
  }),
]
