import { expectLivePaths, readSource, walkFiles } from '@tests/arch/repo-files'
import { importDeclarations } from '@tests/arch/repo-imports'
import { describe, expect, it } from 'vitest'

const SCANNED_EXTENSIONS: readonly string[] = ['.ts', '.tsx']

const SCANNED_ROOTS = ['packages/document/src/headless', 'packages/document/src/html', 'packages/server/src']

const BANNED_DOM_SPECIFIERS = ['happy-dom', '@lexical/headless/dom']

function bannedDomViolationsIn(source: string, rel: string): string[] {
  const violations: string[] = []
  for (const occurrence of importDeclarations(source)) {
    if (
      occurrence.value &&
      BANNED_DOM_SPECIFIERS.some(
        (banned) => occurrence.specifier === banned || occurrence.specifier.startsWith(`${banned}/`),
      )
    ) {
      violations.push(
        `${rel} imports '${occurrence.specifier}' — the server graph takes its DOM from jsdom through resolveHeadlessDom only`,
      )
    }
  }
  return violations
}

function collectBannedDomImports(rootDir: string): string[] {
  return walkFiles(rootDir, { extensions: SCANNED_EXTENSIONS, missing: 'skip' })
    .flatMap((rel) => bannedDomViolationsIn(readSource(rel), rel))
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
