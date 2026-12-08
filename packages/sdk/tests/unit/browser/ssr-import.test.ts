import { REPO_ROOT } from '@kobato/test/repo-root'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

function listSourceFiles(dir: string): string[] {
  const found: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      found.push(...listSourceFiles(full))
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      found.push(full)
    }
  }
  return found
}

describe('tus-js-client stays out of the SSR graph', () => {
  it('references tus-js-client only through a dynamic import in the upload controller', () => {
    const sources = listSourceFiles(join(REPO_ROOT, 'packages/sdk/src'))
    expect(sources.length).toBeGreaterThan(0)

    const referencing: string[] = []
    for (const file of sources) {
      const source = readFileSync(file, 'utf8')
      for (const match of source.matchAll(/tus-js-client/g)) {
        const prefix = source.slice(Math.max(0, match.index - 8), match.index)
        expect(prefix, `${relative(REPO_ROOT, file)} must reach tus-js-client only through import()`).toBe("import('")
      }
      if (source.includes('tus-js-client')) {
        referencing.push(relative(REPO_ROOT, file))
      }
    }

    expect(referencing).toEqual(['packages/sdk/src/browser/resumable-upload.ts'])
  })
})
