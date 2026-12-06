import { isoProject, isoTestGlob } from '@kobato/test/projects/iso-project'
import { testProject } from '@kobato/test/projects/test-project'

const UNIT_TREE = 'packages/api/tests/unit'
const UNIT_SETUP = '@kobato/test/setup/node'

export const apiProjects = [
  testProject({
    name: 'api-unit',
    include: [`${UNIT_TREE}/**/*.test.{ts,tsx}`],
    exclude: [isoTestGlob(UNIT_TREE)],
    setupFiles: [UNIT_SETUP],
  }),
  isoProject({ name: 'api-iso-unit', tree: UNIT_TREE, setupFiles: [UNIT_SETUP] }),
  testProject({
    name: 'api-snaps',
    include: ['packages/api/tests/snaps/**/*.test.{ts,tsx}'],
    setupFiles: ['@kobato/test/setup/snaps'],
  }),
]
