import { REPO_ROOT } from '@kobato/test/repo-root'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { __unstable__loadDesignSystem } from 'tailwindcss'
import { describe, expect, it } from 'vitest'

import { __TOKENS_FOR_TESTS } from '../../../src/document/cn'

const BELOW_THE_LINE_NAMESPACES = new Set(['breakpoint', 'container', 'ring', 'size', 'width', 'z', 'keyframes'])
const THEME_TOKEN_SHEETS = [
  'apps/kobato/src/ui/design/styles/tailwind.css',
  'apps/sayaka/src/ui/design/styles/tokens.css',
] as const

function parseThemeTokens(css: string): Map<string, Set<string>> {
  const byNamespace = new Map<string, Set<string>>()
  const startRe = /@theme(?:\s+inline)?\s*\{/g
  const knownNamespaces = [
    ...new Set([
      ...Object.keys(__TOKENS_FOR_TESTS.registered),
      ...__TOKENS_FOR_TESTS.omitted,
      ...BELOW_THE_LINE_NAMESPACES,
      'z-index',
    ]),
  ].sort((a, b) => b.length - a.length)
  const declRe = new RegExp(`(?:^|\\n)\\s*--(${knownNamespaces.join('|')})-([a-z0-9-]+)\\s*:`, 'g')

  let match: RegExpExecArray | null
  while ((match = startRe.exec(css)) !== null) {
    let depth = 1
    let i = match.index + match[0].length
    const blockStart = i
    while (i < css.length && depth > 0) {
      if (css[i] === '{') {
        depth++
      } else if (css[i] === '}') {
        depth--
      }
      i++
    }
    const block = css.slice(blockStart, i - 1)
    declRe.lastIndex = 0
    let decl: RegExpExecArray | null
    while ((decl = declRe.exec(block)) !== null) {
      const ns = decl[1]!
      const bucket = byNamespace.get(ns) ?? new Set<string>()
      bucket.add(decl[2]!)
      byNamespace.set(ns, bucket)
    }
    startRe.lastIndex = i
  }
  return byNamespace
}

describe('shared cn() token registry ↔ front-end @theme sheets', () => {
  for (const sheetRel of THEME_TOKEN_SHEETS) {
    describe(sheetRel, () => {
      const css = readFileSync(resolve(REPO_ROOT, sheetRel), 'utf8')
      const byNamespace = parseThemeTokens(css)
      const registered = __TOKENS_FOR_TESTS.registered as Record<string, readonly string[]>
      const omitted = new Set<string>(__TOKENS_FOR_TESTS.omitted)

      it('registers or explicitly omits every @theme namespace', () => {
        const undecided = [...byNamespace.keys()]
          .filter((ns) => !Object.hasOwn(registered, ns) && !omitted.has(ns) && !BELOW_THE_LINE_NAMESPACES.has(ns))
          .sort()
        expect(undecided).toEqual([])
      })

      it('mirrors every registered token exactly, with no missing or stale entries', () => {
        const drift: Array<{ namespace: string; missingFromCn: string[]; staleInCn: string[] }> = []
        for (const [namespace, tokens] of Object.entries(registered)) {
          const cssTokens = byNamespace.get(namespace) ?? new Set<string>()
          const cnTokens = new Set(tokens)
          const missingFromCn = [...cssTokens].filter((t) => !cnTokens.has(t)).sort()
          const staleInCn = [...cnTokens].filter((t) => !cssTokens.has(t)).sort()
          if (missingFromCn.length > 0 || staleInCn.length > 0) {
            drift.push({ namespace, missingFromCn, staleInCn })
          }
        }
        expect(drift).toEqual([])
      })

      it('lists only namespaces that still exist in omitted', () => {
        expect([...omitted].filter((ns) => !byNamespace.has(ns))).toEqual([])
      })

      it('emits every transition utility merged in conflictingClassGroups', async () => {
        const ds = await __unstable__loadDesignSystem(`@theme { --spacing: 0.25rem; }\n${css}`, {
          base: resolve(REPO_ROOT, sheetRel, '..'),
          loadStylesheet: (id, basedir) => {
            const file = id.startsWith('@kobato/sdk/')
              ? resolve(REPO_ROOT, 'packages/sdk/src', id.slice('@kobato/sdk/'.length))
              : resolve(basedir, id)
            return Promise.resolve({ path: file, content: readFileSync(file, 'utf-8'), base: resolve(file, '..') })
          },
        })
        for (const utility of [
          'transition-interactive',
          'transition-interactive-bg',
          'transition-filter',
          'transition-field',
        ]) {
          expect(ds.candidatesToCss([utility])[0], `${sheetRel}: ${utility}`).not.toBeNull()
        }
      })
    })
  }
})
