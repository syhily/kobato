import { REPO_ROOT } from '@kobato/test/repo-root'
import { vitestTestBase } from '@kobato/test/vitest.base'
import { testDefine } from '@kobato/test/vitest.define'
import { defineConfig } from 'vitest/config'

export const PERIMETER_UNIT_INCLUDE = ['sdks/perimeter/tests/unit/**/*.test.{js,jsx,ts,tsx}'] as const

export function perimeterUnitProject() {
  return defineConfig({
    root: REPO_ROOT,
    resolve: { tsconfigPaths: true },
    define: testDefine,
    test: {
      ...vitestTestBase,
      name: 'perimeter-unit',
      include: [...PERIMETER_UNIT_INCLUDE],
    },
  })
}
