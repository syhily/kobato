import { readRaw, walkFiles } from '@tests/arch/repo-files'
import { describe, expect, it } from 'vitest'

const TREE = 'packages/server/tests'
const SEAM_FILE = 'packages/server/tests/utils/integration-db.ts'
const SPECIFIER = '@kobato/server/bootstrap/db-lifecycle'

describe('server test tree — the database boot seam', () => {
  it('reaches the bootstrap database lifecycle only through the integration-db util', () => {
    const importers = walkFiles(TREE, { extensions: ['.ts', '.tsx'] }).filter((file) =>
      readRaw(file).includes(SPECIFIER),
    )
    expect(importers).toEqual([SEAM_FILE])
  })
})
