import { testProject } from '@kobato/test/projects/test-project'

export const FONTS_UNIT_INCLUDE = ['packages/fonts/tests/unit/**/*.test.{ts,tsx}'] as const

export function fontsUnitProject() {
  return testProject({
    name: 'fonts-unit',
    setupFiles: [],
    include: [...FONTS_UNIT_INCLUDE],
  })
}
