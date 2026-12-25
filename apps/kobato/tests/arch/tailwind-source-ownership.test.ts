import { REPO_ROOT } from '@kobato/test/repo-root'
import { readRaw, walkFiles } from '@tests/arch/repo-files'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const SOURCE_ROOTS = [
  'apps/kobato/src',
  'apps/sayaka/src',
  'apps/inkling-demo/src',
  'packages/inkling/src',
  'packages/sdk/src',
] as const

const CSS_EXTENSION: readonly string[] = ['.css']

describe('Tailwind source ownership', () => {
  it('keeps every @source inside the package that owns the stylesheet', () => {
    for (const sourceRoot of SOURCE_ROOTS) {
      const packageRoot = resolve(REPO_ROOT, sourceRoot, '..')
      for (const file of walkFiles(sourceRoot, { extensions: CSS_EXTENSION })) {
        for (const match of readRaw(file).matchAll(/@source\s+['"]([^'"]+)['"]/g)) {
          const target = resolve(REPO_ROOT, file, '..', match[1])
          expect(target === packageRoot || target.startsWith(`${packageRoot}/`), `${file}: ${match[1]}`).toBe(true)
        }
      }
    }
  })

  it('terminates every directive at-rule so one directive cannot swallow the next', () => {
    for (const sourceRoot of SOURCE_ROOTS) {
      for (const file of walkFiles(sourceRoot, { extensions: CSS_EXTENSION })) {
        for (const line of readRaw(file).split('\n')) {
          const trimmed = line.trim()
          if (!/^@(?:source|import|custom-variant|plugin)\b/.test(trimmed)) {
            continue
          }
          expect(trimmed.endsWith(';') || trimmed.endsWith('{'), `${file}: ${trimmed}`).toBe(true)
        }
      }
    }
  })

  it('compiles Tailwind exactly once per surface entry and shares one theme sheet across product surfaces', () => {
    const productEntries = [
      'apps/kobato/src/styles/admin.css',
      'apps/sayaka/src/styles/public.css',
      'apps/inkling-demo/src/styles/public.css',
    ]
    for (const sourceRoot of SOURCE_ROOTS) {
      for (const file of walkFiles(sourceRoot, { extensions: CSS_EXTENSION })) {
        const source = readRaw(file)
        const isEntry = productEntries.includes(file)
        if (isEntry) {
          expect(source, file).toContain("@import 'tailwindcss")
        } else {
          expect(source, `${file} must be a partial, not its own Tailwind compile`).not.toMatch(
            /@import\s+['"]tailwindcss['"]/,
          )
        }
      }
    }
    for (const entry of productEntries) {
      expect(readRaw(entry), entry).toContain('@kobato/sdk/styles/theme.css')
    }
  })
})
