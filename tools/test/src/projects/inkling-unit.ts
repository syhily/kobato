import type { Plugin } from 'vite'

import { testProject } from '@kobato/test/projects/test-project'
import { REPO_ROOT } from '@kobato/test/repo-root'
import path from 'node:path'

export const INKLING_UNIT_INCLUDE = ['packages/inkling/tests/unit/**/*.test.{js,jsx,ts,tsx}'] as const

const SETUP_FILE = path.resolve(REPO_ROOT, 'packages/inkling/tests/setup.ts')

export function inklingUnitProject(plugins: Array<Plugin | Plugin[]>) {
  return testProject({
    name: 'inkling-unit',
    plugins: plugins.flat(),
    pool: 'vmThreads',
    environment: 'jsdom',
    setupFiles: [SETUP_FILE],
    inlineDeps: ['@testing-library/jest-dom'],
    include: [...INKLING_UNIT_INCLUDE],
  })
}
