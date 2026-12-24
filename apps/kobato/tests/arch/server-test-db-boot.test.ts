import { walkFiles } from '@tests/arch/repo-files'
import { importsOf } from '@tests/arch/repo-imports'
import { resolveImport } from '@tests/arch/workspace-specifier'
import { describe, expect, it } from 'vitest'

const TREE = 'packages/server/tests'
const SEAM_FILE = 'packages/server/tests/utils/integration-db.ts'
const SEAM_TARGET = 'packages/server/src/bootstrap/db-lifecycle.ts'

describe('server test tree — the database boot seam', () => {
  it('reaches the bootstrap database lifecycle only through the integration-db util', () => {
    const importers = walkFiles(TREE, { extensions: ['.ts', '.tsx'] }).filter((file) =>
      importsOf(file).some((occurrence) => resolveImport(file, occurrence.specifier) === SEAM_TARGET),
    )
    expect(importers).toEqual([SEAM_FILE])
  })
})
