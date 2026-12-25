import { REPO_ROOT } from '@kobato/test/repo-root'
import { readRaw } from '@tests/arch/repo-files'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('oxlint tailwindcss entryPoint config contract', () => {
  it('points every tailwindcss entryPoint files glob at an existing directory prefix and an existing CSS entry', () => {
    const source = readRaw('oxlint.config.ts')
    const block = /tailwindcss:\s*\{\s*entryPoint:\s*\[([\s\S]*?)\]\s*,\s*\}/.exec(source)?.[1] ?? ''
    expect(block, 'tailwindcss.entryPoint block not found in oxlint.config.ts').not.toBe('')

    const entries = [...block.matchAll(/files:\s*(\[[^\]]*\]|'[^']*'),\s*use:\s*'([^']+)'/g)].map((match) => {
      const filesExpr = match[1] ?? ''
      const use = match[2] ?? ''
      const patterns = filesExpr.startsWith('[')
        ? [...filesExpr.matchAll(/'([^']+)'/g)].map((m) => m[1] ?? '')
        : [filesExpr.replace(/^'|'$/g, '')]
      return { patterns, use }
    })
    expect(entries.length).toBeGreaterThanOrEqual(5)

    for (const entry of entries) {
      expect(existsSync(join(REPO_ROOT, entry.use)), `entryPoint use CSS missing: ${entry.use}`).toBe(true)
      for (const pattern of entry.patterns) {
        const staticPrefix = pattern.split('*')[0]?.replace(/\/$/, '') ?? ''
        if (staticPrefix === '' || staticPrefix === '.') {
          continue
        }
        expect(
          existsSync(join(REPO_ROOT, staticPrefix)),
          `entryPoint files glob "${pattern}" points to a non-existent path prefix "${staticPrefix}"`,
        ).toBe(true)
      }
    }

    const headlessEntry = entries.find((entry) =>
      entry.patterns.some((pattern) => pattern.includes('packages/document/src/headless')),
    )
    expect(headlessEntry, 'persisted headless card sources must be linted against the public stylesheet').toBeDefined()
    expect(headlessEntry?.use).toBe('apps/sayaka/src/styles/public.css')
  })
})
