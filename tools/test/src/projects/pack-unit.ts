import { testProject } from '@kobato/test/projects/test-project'

export const PACK_UNIT_INCLUDE = ['tools/pack/tests/unit/**/*.test.{ts,tsx}'] as const

export function packUnitProject() {
  return testProject({
    name: 'pack-unit',
    setupFiles: [],
    include: [...PACK_UNIT_INCLUDE],
  })
}
