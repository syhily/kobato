import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = process.cwd()
const TREE = 'packages/server/tests'
const SEAM_FILE = 'packages/server/tests/utils/integration-db.ts'
const SPECIFIER = '@kobato/server/bootstrap/db-lifecycle'

function collectTestFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...collectTestFiles(path))
      continue
    }
    if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      files.push(relative(REPO_ROOT, path).replace(/\\/g, '/'))
    }
  }
  return files
}

describe('server test tree — the database boot seam', () => {
  it('reaches the bootstrap database lifecycle only through the integration-db util', () => {
    const importers = collectTestFiles(join(REPO_ROOT, TREE)).filter((file) =>
      readFileSync(join(REPO_ROOT, file), 'utf8').includes(SPECIFIER),
    )
    expect(importers).toEqual([SEAM_FILE])
  })
})
