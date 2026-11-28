import type { Plugin } from 'vite'

import { REPO_ROOT } from '@kobato/test/repo-root'
import { vitestTestBase } from '@kobato/test/vitest.base'
import { testDefine } from '@kobato/test/vitest.define'
import path from 'node:path'
import { defineConfig } from 'vitest/config'

export const COMMENTS_UNIT_INCLUDE = ['sdks/comments/tests/unit/**/*.test.{js,jsx,ts,tsx}'] as const

const SETUP_FILE = path.resolve(REPO_ROOT, 'sdks/comments/tests/setup.ts')

export function commentsUnitProject(plugins: Array<Plugin | Plugin[]>) {
  return defineConfig({
    root: REPO_ROOT,
    plugins: plugins.flat(),
    resolve: { tsconfigPaths: true },
    define: testDefine,
    test: {
      ...vitestTestBase,
      name: 'comments-unit',
      pool: 'vmThreads',
      environment: 'jsdom',
      setupFiles: [SETUP_FILE],
      server: {
        deps: {
          inline: ['@testing-library/jest-dom'],
        },
      },
      include: [...COMMENTS_UNIT_INCLUDE],
    },
  })
}
