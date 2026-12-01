import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const PROJECT_ROOT = process.cwd()

const SCANNED_ROOTS = ['packages/document/src/headless', 'packages/document/src/html', 'packages/server/src']

const BANNED_DOM_SPECIFIERS = ['happy-dom', '@lexical/headless/dom']

function walk(dir: string, callback: (filePath: string) => void) {
  if (!existsSync(dir)) {
    return
  }
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry)
    const stat = statSync(fullPath)
    if (stat.isDirectory()) {
      walk(fullPath, callback)
    } else if (stat.isFile() && (entry.endsWith('.ts') || entry.endsWith('.tsx'))) {
      callback(fullPath)
    }
  }
}

function relativePath(absolutePath: string): string {
  return relative(PROJECT_ROOT, absolutePath).replace(/\\/g, '/')
}

function getValueSpecifiers(source: string): string[] {
  const specifiers: string[] = []
  let match: RegExpExecArray | null
  const fromRegex =
    /import\s+(type\s+)?(?:[\w$]+\s*,\s*)?(?:\{[^}]*\}|\*\s+as\s+[\w$]+)?(?:[\w$]+)?\s+from\s+['"]([^'"]+)['"]/g
  while ((match = fromRegex.exec(source)) !== null) {
    if (!match[1]) {
      specifiers.push(match[2])
    }
  }

  const sideEffectRegex = /import\s+['"]([^'"]+)['"]/g
  while ((match = sideEffectRegex.exec(source)) !== null) {
    specifiers.push(match[1])
  }
  const dynamicRegex = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  while ((match = dynamicRegex.exec(source)) !== null) {
    specifiers.push(match[1])
  }
  return specifiers
}

function collectBannedDomImports(rootDir: string): string[] {
  const violations: string[] = []
  walk(rootDir, (filePath) => {
    const rel = relativePath(filePath)
    const source = readFileSync(filePath, 'utf-8')
    for (const specifier of getValueSpecifiers(source)) {
      if (BANNED_DOM_SPECIFIERS.some((banned) => specifier === banned || specifier.startsWith(`${banned}/`))) {
        violations.push(
          `${rel} imports '${specifier}' — the server graph takes its DOM from jsdom through resolveHeadlessDom only`,
        )
      }
    }
  })
  return violations.sort()
}

describe('headless DOM graph', () => {
  for (const root of SCANNED_ROOTS) {
    it(`${root}/ never imports happy-dom or @lexical/headless/dom`, () => {
      expect(collectBannedDomImports(join(PROJECT_ROOT, root))).toEqual([])
    })
  }

  it('tripwire: reports a banned DOM import with file and specifier, and ignores type-only ones', () => {
    const fixtureRoot = mkdtempSync(join(tmpdir(), 'headless-dom-guard-'))
    try {
      const leak = join(fixtureRoot, 'leak.ts')
      writeFileSync(
        leak,
        [
          "import { withDOM } from '@lexical/headless/dom'",
          "import { Window } from 'happy-dom'",
          'export const run = () => withDOM(() => new Window())',
        ].join('\n'),
      )
      const typesOnly = join(fixtureRoot, 'types-only.ts')
      writeFileSync(
        typesOnly,
        ["import type { BrowserPage } from 'happy-dom'", 'export type Page = BrowserPage'].join('\n'),
      )

      const violations = collectBannedDomImports(fixtureRoot)
      expect(violations).toHaveLength(2)
      for (const specifier of ['@lexical/headless/dom', 'happy-dom']) {
        expect(
          violations.some((v) => v.includes('leak.ts') && v.includes(`'${specifier}'`)),
          `expected a violation naming leak.ts and '${specifier}'`,
        ).toBe(true)
      }
      expect(violations.some((v) => v.includes('types-only.ts'))).toBe(false)
    } finally {
      rmSync(fixtureRoot, { recursive: true, force: true })
    }
  })
})
