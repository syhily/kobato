import { REPO_ROOT } from '@kobato/test/repo-root'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(resolve(REPO_ROOT, 'apps/kobato/src/ui/styles/inkling-editor.css'), 'utf8')

describe('page editor canvas scope contract', () => {
  it('applies canvas geometry only to the top-level editor canvas, never nested rich-text surfaces', () => {
    expect(css).toContain('[data-kobato-editor-scroll] > .inkling-lexical')
    for (const match of css.matchAll(/\.kobato-page-editor\s+\.inkling-lexical[^{]*\{([^}]*)\}/g)) {
      expect(match[1]).not.toMatch(/zoom\s*:/)
    }
  })
})
