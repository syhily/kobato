import { apiProjects } from '@kobato/test/projects/api-projects'
import baseSnapsProject from '@kobato/test/projects/base-snaps'
import baseUnitProject from '@kobato/test/projects/base-unit'
import { dbProjects } from '@kobato/test/projects/db-projects'
import { kobatoAppProjects } from '@kobato/test/projects/kobato-app-projects'
import { sayakaAppProjects } from '@kobato/test/projects/sayaka-app-projects'
import { serverProjects } from '@kobato/test/projects/server-projects'
import { uiProjects } from '@kobato/test/projects/ui-projects'

export const inklingUnitConfigPath = 'sdks/inkling/tests/vitest.config.ts'
export const commentsUnitConfigPath = 'sdks/comments/tests/vitest.config.ts'
export const perimeterUnitConfigPath = 'sdks/perimeter/tests/vitest.config.ts'
export const demoUnitConfigPath = 'apps/inkling-demo/tests/vitest.config.ts'
export const packUnitConfigPath = 'tools/pack/tests/unit/vitest.config.ts'
export const fontSplitUnitConfigPath = 'packages/font-split/tests/unit/vitest.config.ts'

export const allTestProjects = [
  baseUnitProject,
  baseSnapsProject,
  ...uiProjects,
  ...dbProjects,
  ...serverProjects,
  ...apiProjects,
  ...kobatoAppProjects,
  ...sayakaAppProjects,
  inklingUnitConfigPath,
  commentsUnitConfigPath,
  perimeterUnitConfigPath,
  demoUnitConfigPath,
  packUnitConfigPath,
  fontSplitUnitConfigPath,
]
