import { REPO_ROOT } from '@kobato/test/repo-root'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { __unstable__loadDesignSystem } from 'tailwindcss'
import { describe, expect, it } from 'vitest'

const THEME_SHEET = resolve(REPO_ROOT, 'packages/sdk/src/styles/theme.css')

describe('shared theme sheet', () => {
  it('compiles every custom font-size token and shared transition utility', async () => {
    const css = readFileSync(THEME_SHEET, 'utf8')
    const ds = await __unstable__loadDesignSystem(
      `@theme { --spacing: 0.25rem; }
${css}`,
      {
        base: resolve(REPO_ROOT, 'packages/sdk/src/styles'),
        loadStylesheet: (id, basedir) => {
          const file = id.startsWith('@kobato/sdk/')
            ? resolve(REPO_ROOT, 'packages/sdk/src', id.slice('@kobato/sdk/'.length))
            : resolve(basedir, id)
          return Promise.resolve({ path: file, content: readFileSync(file, 'utf-8'), base: resolve(file, '..') })
        },
      },
    )
    for (const candidate of [
      'text-md',
      'text-toc-toggle',
      'text-nano',
      'transition-interactive',
      'transition-interactive-bg',
      'transition-filter',
      'transition-field',
    ]) {
      expect(ds.candidatesToCss([candidate])[0], candidate).not.toBeNull()
    }
  })
})
