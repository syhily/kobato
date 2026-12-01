import { REPO_ROOT } from '@kobato/test/repo-root'
import { vitestTestBase } from '@kobato/test/vitest.base'
import { testDefine } from '@kobato/test/vitest.define'
import path from 'node:path'
import { defineConfig } from 'vitest/config'

export const DOCUMENT_UNIT_INCLUDE = ['packages/document/tests/unit/**/*.test.{js,jsx,ts,tsx}'] as const

const SETUP_FILE = path.resolve(REPO_ROOT, 'packages/document/tests/setup.ts')

export function documentUnitProject() {
  return defineConfig({
    root: REPO_ROOT,
    resolve: { tsconfigPaths: true },
    define: testDefine,
    test: {
      ...vitestTestBase,
      name: 'document-unit',
      pool: 'vmThreads',
      environment: 'jsdom',
      setupFiles: [SETUP_FILE],
      include: [...DOCUMENT_UNIT_INCLUDE],
    },
  })
}
