import { REPO_ROOT } from '@kobato/test/repo-root'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(resolve(REPO_ROOT, 'apps/kobato/src/ui/styles/inkling-editor.css'), 'utf8')

describe('page editor canvas scope contract', () => {
  it('pins the canvas geometry rule to the top-level .inkling-lexical', () => {
    expect(css).toContain('[data-kobato-editor-scroll] > .inkling-lexical')
  })

  it('no bare descendant .inkling-lexical rule carries canvas geometry', () => {
    for (const match of css.matchAll(/\.kobato-page-editor\s+\.inkling-lexical[^{]*\{([^}]*)\}/g)) {
      expect(match[1]).not.toMatch(/padding|zoom|max-width|margin-inline/)
    }
  })
})
