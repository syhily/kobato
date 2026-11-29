import { REPO_ROOT } from '@kobato/test/repo-root'
import { vitestTestBase } from '@kobato/test/vitest.base'
import { testDefine } from '@kobato/test/vitest.define'
import { defineConfig } from 'vitest/config'

export const HONO_UNIT_INCLUDE = ['sdks/hono/tests/unit/**/*.test.{js,jsx,ts,tsx}'] as const

export function honoUnitProject() {
  return defineConfig({
    root: REPO_ROOT,
    resolve: { tsconfigPaths: true },
    define: testDefine,
    test: {
      ...vitestTestBase,
      name: 'hono-unit',
      include: [...HONO_UNIT_INCLUDE],
    },
  })
}
