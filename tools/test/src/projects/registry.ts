import { apiProjects } from '@kobato/test/projects/api-projects'
import { dbProjects } from '@kobato/test/projects/db-projects'
import { kobatoAppProjects } from '@kobato/test/projects/kobato-app-projects'
import { sayakaAppProjects } from '@kobato/test/projects/sayaka-app-projects'
import { sdkProjects } from '@kobato/test/projects/sdk-projects'
import { serverProjects } from '@kobato/test/projects/server-projects'

export const documentUnitConfigPath = 'packages/document/tests/vitest.config.ts'
export const inklingUnitConfigPath = 'packages/inkling/tests/vitest.config.ts'
export const demoUnitConfigPath = 'apps/inkling-demo/tests/vitest.config.ts'
export const packUnitConfigPath = 'tools/pack/tests/unit/vitest.config.ts'
export const fontsUnitConfigPath = 'packages/fonts/tests/unit/vitest.config.ts'
export const warmupUnitConfigPath = 'packages/warmup/tests/unit/vitest.config.ts'

export const allTestProjects = [
  ...dbProjects,
  ...serverProjects,
  ...apiProjects,
  ...sdkProjects,
  ...kobatoAppProjects,
  ...sayakaAppProjects,
  documentUnitConfigPath,
  inklingUnitConfigPath,
  demoUnitConfigPath,
  packUnitConfigPath,
  fontsUnitConfigPath,
  warmupUnitConfigPath,
]
