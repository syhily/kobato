import { testProject } from '@kobato/test/projects/test-project'
import { REPO_ROOT } from '@kobato/test/repo-root'
import path from 'node:path'

export const DOCUMENT_UNIT_INCLUDE = ['packages/document/tests/unit/**/*.test.{js,jsx,ts,tsx}'] as const

const SETUP_FILE = path.resolve(REPO_ROOT, 'packages/document/tests/setup.ts')

export function documentUnitProject() {
  return testProject({
    name: 'document-unit',
    pool: 'vmThreads',
    environment: 'jsdom',
    setupFiles: [SETUP_FILE],
    include: [...DOCUMENT_UNIT_INCLUDE],
  })
}
