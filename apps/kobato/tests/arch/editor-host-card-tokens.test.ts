import { KOBATO_HOST_CARD_NODE_TYPES } from '@kobato/api/floor/lexical/node-whitelist'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const editorCss = readFileSync(resolve(REPO_ROOT, 'apps/kobato/src/ui/styles/inkling-editor.css'), 'utf8')
const inklingIndexCss = readFileSync(resolve(REPO_ROOT, 'packages/inkling/src/styles/index.css'), 'utf8')
const inklingThemeCss = readFileSync(resolve(REPO_ROOT, 'packages/inkling/src/styles/theme.css'), 'utf8')

describe('host-card scale isolation contract', () => {
  it('keeps Inkling theme tokens free of host spacing, text, radius, and container overrides', () => {
    for (const forbidden of [
      '--spacing:',
      '--text-xs:',
      '--text-sm:',
      '--text-md:',
      '--text-lg:',
      '--text-xl:',
      '--text-2xl:',
      '--radius-sm:',
      '--radius-md:',
      '--radius-lg:',
      '--radius-xl:',
      '--max-width-sm:',
      '--max-width-md:',
      '--font-sans:',
      '--font-serif:',
      '--font-mono:',
    ]) {
      expect(inklingThemeCss, `Inkling @theme must not shadow host token ${forbidden}`).not.toContain(forbidden)
    }
  })

  it('scopes shared token overrides to .inkling-lexical only and never to :root', () => {
    const scoped = /\.inkling-lexical,\s*\[data-inkling-portal\]\s*\{([\s\S]*?)\}/.exec(inklingIndexCss)?.[1] ?? ''
    expect(scoped).not.toBe('')
    expect(scoped).toContain('--font-sans: var(--ik-font-sans)')
    expect(inklingIndexCss).not.toMatch(/:root\s*\{[^}]*--(?:text|spacing|radius)-/)
  })

  it('keeps editor canvas geometry scoped to the top-level canvas without zoom hacks', () => {
    expect(editorCss).not.toMatch(/\bzoom\s*:/)
    expect(KOBATO_HOST_CARD_NODE_TYPES.length).toBeGreaterThan(0)
  })
})
