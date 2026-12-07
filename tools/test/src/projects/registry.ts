import { apiProjects } from '@kobato/test/projects/api-projects'
import { dbProjects } from '@kobato/test/projects/db-projects'
import { fontsUnitProject } from '@kobato/test/projects/fonts-unit'
import { kobatoAppProjects } from '@kobato/test/projects/kobato-app-projects'
import { packUnitProject } from '@kobato/test/projects/pack-unit'
import { sayakaAppProjects } from '@kobato/test/projects/sayaka-app-projects'
import { sdkProjects } from '@kobato/test/projects/sdk-projects'
import { serverProjects } from '@kobato/test/projects/server-projects'
import { warmupUnitProject } from '@kobato/test/projects/warmup-unit'

export const documentUnitConfigPath = 'packages/document/tests/vitest.config.ts'
export const inklingUnitConfigPath = 'packages/inkling/tests/vitest.config.ts'
export const demoUnitConfigPath = 'apps/inkling-demo/tests/vitest.config.ts'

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
  packUnitProject(),
  fontsUnitProject(),
  warmupUnitProject(),
]
