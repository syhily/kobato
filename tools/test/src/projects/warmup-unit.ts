import { testProject } from '@kobato/test/projects/test-project'

export const WARMUP_UNIT_INCLUDE = ['packages/warmup/tests/unit/**/*.test.{ts,tsx}'] as const

export function warmupUnitProject() {
  return testProject({
    name: 'warmup-unit',
    setupFiles: [],
    include: [...WARMUP_UNIT_INCLUDE],
  })
}
