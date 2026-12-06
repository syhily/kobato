import { expectLivePaths, readRaw, walkFiles } from '@tests/arch/repo-scan'
import { describe, expect, it } from 'vitest'

const SCANNED_EXTENSIONS: readonly string[] = ['.ts', '.tsx']

const SCANNED_ROOTS = ['packages/document/src/headless', 'packages/document/src/html', 'packages/server/src']

const BANNED_DOM_SPECIFIERS = ['happy-dom', '@lexical/headless/dom']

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

function bannedDomViolationsIn(source: string, rel: string): string[] {
  const violations: string[] = []
  for (const specifier of getValueSpecifiers(source)) {
    if (BANNED_DOM_SPECIFIERS.some((banned) => specifier === banned || specifier.startsWith(`${banned}/`))) {
      violations.push(
        `${rel} imports '${specifier}' — the server graph takes its DOM from jsdom through resolveHeadlessDom only`,
      )
    }
  }
  return violations
}

function collectBannedDomImports(rootDir: string): string[] {
  return walkFiles(rootDir, { extensions: SCANNED_EXTENSIONS, missing: 'skip' })
    .flatMap((rel) => bannedDomViolationsIn(readRaw(rel), rel))
    .sort()
}

describe('headless DOM graph', () => {
  expectLivePaths([...SCANNED_ROOTS], 'SCANNED_ROOTS')
  for (const root of SCANNED_ROOTS) {
    it(`${root}/ never imports happy-dom or @lexical/headless/dom`, () => {
      expect(collectBannedDomImports(root)).toEqual([])
    })
  }

  it('tripwire: reports a banned DOM import with file and specifier, and ignores type-only ones', () => {
    const violations = [
      ...bannedDomViolationsIn(
        [
          "import { withDOM } from '@lexical/headless/dom'",
          "import { Window } from 'happy-dom'",
          'export const run = () => withDOM(() => new Window())',
        ].join('\n'),
        'leak.ts',
      ),
      ...bannedDomViolationsIn(
        "import type { BrowserPage } from 'happy-dom'\nexport type Page = BrowserPage",
        'types-only.ts',
      ),
    ].sort()
    expect(violations).toHaveLength(2)
    for (const specifier of ['@lexical/headless/dom', 'happy-dom']) {
      expect(
        violations.some((v) => v.includes('leak.ts') && v.includes(`'${specifier}'`)),
        `expected a violation naming leak.ts and '${specifier}'`,
      ).toBe(true)
    }
    expect(violations.some((v) => v.includes('types-only.ts'))).toBe(false)
  })
})
