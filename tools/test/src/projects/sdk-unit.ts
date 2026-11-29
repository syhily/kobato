import { REPO_ROOT } from '@kobato/test/repo-root'
import { vitestTestBase } from '@kobato/test/vitest.base'
import { testDefine } from '@kobato/test/vitest.define'
import { defineConfig } from 'vitest/config'

export const SDK_UNIT_INCLUDE = ['packages/sdk/tests/unit/**/*.test.{js,jsx,ts,tsx}'] as const

export function sdkUnitProject() {
  return defineConfig({
    root: REPO_ROOT,
    resolve: { tsconfigPaths: true },
    define: testDefine,
    test: {
      ...vitestTestBase,
      name: 'sdk-unit',
      include: [...SDK_UNIT_INCLUDE],
    },
  })
}
