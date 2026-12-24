import type { CommentSyntax } from '@tests/arch/repo-comments'

import { commentSpans } from '@tests/arch/repo-comments'
import { REPOSITORY_WALK_IGNORE_DIRS, readRaw, walkFiles } from '@tests/arch/repo-files'
import { basename } from 'node:path'
import { describe, expect, it } from 'vitest'

const SCAN_ROOTS = ['apps', 'packages', 'tools']

const SOURCE_SYNTAX: readonly { readonly extensions: readonly string[]; readonly syntax: CommentSyntax }[] = [
  { extensions: ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'], syntax: 'js' },
  { extensions: ['.css'], syntax: 'css' },
  { extensions: ['.rs'], syntax: 'rust' },
  { extensions: ['.sh'], syntax: 'shell' },
  { extensions: ['.toml'], syntax: 'toml' },
  { extensions: ['.service'], syntax: 'systemd' },
]

const BUILD_OUTPUT = /^(?:apps|packages|tools)\/[^/]+\/(?:build|dist|\.vite|coverage|target)\//

const SHEBANG = /^#!\/(?:usr\/bin\/env )?(?:bin\/)?(?:sh|bash|dash|zsh)\b/

const VENDORED_TREES = ['packages/db/drizzle/', 'packages/server/src/domains/media/fonts/vendor/']

const BANNED_PATTERNS: readonly { pattern: RegExp; label: string }[] = [
  { pattern: /\bmoved (from|here|into|out of)\b/i, label: 'moved-from narration' },
  { pattern: /\bformerly\b/i, label: '"formerly"' },
  { pattern: /\bused to be\b/i, label: '"used to be"' },
  { pattern: /\bpre-split\b/i, label: '"pre-split"' },
  { pattern: /\bthe former\b/i, label: '"the former"' },
  { pattern: /\brenamed (from|to)\b/i, label: 'rename narration' },
  { pattern: /\bwas previously\b/i, label: '"was previously"' },
]

interface ScannedSpan {
  readonly rel: string
  readonly text: string
}

function syntaxOf(base: string): CommentSyntax | null {
  const entry = SOURCE_SYNTAX.find((candidate) => candidate.extensions.some((extension) => base.endsWith(extension)))
  return entry === undefined ? null : entry.syntax
}

function scannedSpans(): ScannedSpan[] {
  const spans: ScannedSpan[] = []
  for (const root of SCAN_ROOTS) {
    for (const rel of walkFiles(root, { extensions: null, ignore: REPOSITORY_WALK_IGNORE_DIRS })) {
      const base = basename(rel)
      if (base.startsWith('.') || BUILD_OUTPUT.test(rel) || VENDORED_TREES.some((prefix) => rel.startsWith(prefix))) {
        continue
      }
      const extensionSyntax = syntaxOf(base)
      if (base.includes('.') && extensionSyntax === null) {
        continue
      }
      const source = readRaw(rel)
      const syntax = extensionSyntax ?? (SHEBANG.test(source.split('\n')[0]) ? 'shell' : null)
      if (syntax === null) {
        continue
      }
      for (const span of commentSpans(source, syntax)) {
        spans.push({ rel, text: span.text })
      }
    }
  }
  return spans
}

const COMMENT_SPANS = scannedSpans()

describe('comment hygiene', () => {
  it('allows invariant, protocol, and rationale comments but forbids history narration', () => {
    const offenders: string[] = []
    for (const { rel, text } of COMMENT_SPANS) {
      for (const { pattern, label } of BANNED_PATTERNS) {
        if (pattern.test(text)) {
          offenders.push(`${rel}: [${label}] ${text.replace(/\s+/g, ' ').slice(0, 120)}`)
          break
        }
      }
    }
    expect(offenders, 'a comment explains the present invariant or rationale, never how files moved').toEqual([])
  })

  it('scans live source trees', () => {
    expect(COMMENT_SPANS.length).toBeGreaterThan(0)
  })
})
