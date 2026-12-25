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

  it('wraps every rule in unlayered-imported partials inside an explicit cascade layer', () => {
    const productEntries = new Set([
      'apps/kobato/src/styles/admin.css',
      'apps/sayaka/src/styles/public.css',
      'apps/inkling-demo/src/styles/public.css',
    ])
    const allCss = SOURCE_ROOTS.flatMap((sourceRoot) => walkFiles(sourceRoot, { extensions: CSS_EXTENSION }))
    const wrappedByImportLayer = new Set<string>()
    for (const file of allCss) {
      for (const match of readRaw(file).matchAll(/@import\s+['"]([^'"]+)['"]\s+layer\([^)]*\)/g)) {
        wrappedByImportLayer.add(resolve(REPO_ROOT, file, '..', match[1]))
      }
    }
    expect(wrappedByImportLayer.size).toBeGreaterThan(0)
    for (const sourceRoot of SOURCE_ROOTS) {
      for (const file of walkFiles(sourceRoot, { extensions: CSS_EXTENSION })) {
        const absFile = resolve(REPO_ROOT, file)
        if (productEntries.has(file) || wrappedByImportLayer.has(absFile)) {
          continue
        }
        const source = readRaw(file).replace(/\/\*[\s\S]*?\*\//g, '')
        const stack: boolean[] = []
        let prelude = ''
        for (let index = 0; index < source.length; index += 1) {
          const ch = source[index]
          if (ch === "'" || ch === '"') {
            const quote = ch
            prelude += ch
            index += 1
            while (index < source.length && source[index] !== quote) {
              if (source[index] === '\\') {
                prelude += source[index]
                index += 1
              }
              prelude += source[index]
              index += 1
            }
            prelude += source[index]
            continue
          }
          if (ch === '{') {
            const header = prelude.trim().replace(/\s+/g, ' ')
            const parentLayered = stack.some(Boolean)
            const selfLayered =
              header.startsWith('@layer') ||
              header.startsWith('@utility') ||
              header.startsWith('@theme') ||
              header.startsWith('@custom-variant')
            stack.push(parentLayered || selfLayered)
            if (!parentLayered && !selfLayered) {
              expect(
                header.startsWith('@media') ||
                  header.startsWith('@supports') ||
                  header.startsWith('@scope') ||
                  header.startsWith('@container'),
                `${file}: "${header}" must live inside an explicit @layer so it cannot outrank utilities`,
              ).toBe(true)
            }
            prelude = ''
            continue
          }
          if (ch === '}') {
            stack.pop()
            prelude = ''
            continue
          }
          if (ch === ';' && stack.length === 0) {
            prelude = ''
            continue
          }
          prelude += ch
        }
      }
    }
  })
})
