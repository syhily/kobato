import type { CommentSpan, CommentSyntax } from '@tests/arch/repo-comments'

import { REPO_ROOT } from '@kobato/test/repo-root'
import { commentSpans } from '@tests/arch/repo-comments'
import { REPOSITORY_WALK_IGNORE_DIRS, expectLivePaths, readRaw, walkFiles } from '@tests/arch/repo-files'
import { readdirSync } from 'node:fs'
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

const EXEMPT_TREES = [
  'packages/inkling/src/nodes/base/',
  'packages/inkling/src/utils/draggable/',
  'packages/server/src/domains/fonts/vendor/',
  'packages/db/drizzle/',
]

const TOOL_DIRECTIVES: readonly string[] = [
  '@ts-expect-error',
  '<reference',
  'oxlint-',
  'eslint-',
  'oxfmt-ignore',
  '@vite-ignore',
  '@vitest-environment',
  'c8 ignore',
  '@deprecated',
]

const AUDITED_NOTICES: Readonly<Record<string, number>> = {
  'apps/kobato/src/ui/design/lib/cva.ts': 1,
  'apps/sayaka/src/ui/design/lib/cva.ts': 1,
  'packages/inkling/src/hooks/useInklingTextEntity.ts': 1,
  'packages/inkling/src/hooks/useTypeaheadTriggerMatch.ts': 1,
  'packages/inkling/tests/utils/get-dom-range-rect.ts': 1,
  'packages/server/src/http/middlewares/dynamic-body-limit.ts': 1,
  'packages/server/src/http/middlewares/fixed-body-limit.ts': 1,
}

const BANNED_PATTERNS: readonly { pattern: RegExp; label: string }[] = [
  { pattern: /\bmoved (from|here|into|out of)\b/i, label: 'moved-from narration' },
  { pattern: /\bformerly\b/i, label: '"formerly"' },
  { pattern: /\bused to be\b/i, label: '"used to be"' },
  { pattern: /\bpre-split\b/i, label: '"pre-split"' },
  { pattern: /\bthe former\b/i, label: '"the former"' },
  { pattern: /\brenamed (from|to)\b/i, label: 'rename narration' },
  { pattern: /\bwas previously\b/i, label: '"was previously"' },
  { pattern: /\bno longer (is|are|was|were)\b/i, label: 'past-state narration' },
]

interface ScannedSpan {
  readonly rel: string
  readonly source: string
  readonly span: CommentSpan
}

function syntaxOf(base: string): CommentSyntax | null {
  const entry = SOURCE_SYNTAX.find((candidate) => candidate.extensions.some((extension) => base.endsWith(extension)))
  return entry === undefined ? null : entry.syntax
}

function repositorySpans(): ScannedSpan[] {
  const scanned: ScannedSpan[] = []
  for (const root of SCAN_ROOTS) {
    for (const rel of walkFiles(root, { extensions: null, ignore: REPOSITORY_WALK_IGNORE_DIRS })) {
      const base = basename(rel)
      if (base.startsWith('.') || BUILD_OUTPUT.test(rel) || EXEMPT_TREES.some((prefix) => rel.startsWith(prefix))) {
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
        scanned.push({ rel, source, span })
      }
    }
  }
  return scanned
}

function rootConfigSpans(): ScannedSpan[] {
  const scanned: ScannedSpan[] = []
  for (const entry of readdirSync(REPO_ROOT, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name.startsWith('.')) {
      continue
    }
    const syntax = syntaxOf(entry.name)
    if (syntax === null) {
      continue
    }
    const source = readRaw(entry.name)
    for (const span of commentSpans(source, syntax)) {
      scanned.push({ rel: entry.name, source, span })
    }
  }
  return scanned
}

const REPOSITORY_SPANS: readonly ScannedSpan[] = [...repositorySpans(), ...rootConfigSpans()]

function normalizedText(span: CommentSpan): string {
  return span.text.replace(/^[\s/*]+/, '')
}

function isToolDirective(normalized: string): boolean {
  if (!TOOL_DIRECTIVES.some((directive) => normalized.startsWith(directive))) {
    return false
  }
  if (!normalized.startsWith('@ts-expect-error')) {
    return true
  }
  return /[a-z0-9]/i.test(normalized.slice('@ts-expect-error'.length))
}

function looksLikeNotice(source: string, span: CommentSpan): boolean {
  if (source.startsWith('/*', span.start)) {
    return span.text.includes('Copyright')
  }
  const normalized = normalizedText(span)
  return normalized.startsWith('Adapted from') || normalized.includes('Copyright')
}

describe('comment hygiene', () => {
  it('carries no comments except tool directives and registered third-party notices', () => {
    const offenders: string[] = []
    const noticeCounts = new Map<string, number>()
    for (const { rel, source, span } of REPOSITORY_SPANS) {
      const normalized = normalizedText(span)
      if (isToolDirective(normalized)) {
        continue
      }
      const allowed = AUDITED_NOTICES[rel]
      const counted = noticeCounts.get(rel) ?? 0
      if (allowed !== undefined && counted < allowed && looksLikeNotice(source, span)) {
        noticeCounts.set(rel, counted + 1)
        continue
      }
      offenders.push(`${rel}:${span.line}: ${normalized.slice(0, 120)}`)
    }
    for (const [rel, allowed] of Object.entries(AUDITED_NOTICES)) {
      const counted = noticeCounts.get(rel) ?? 0
      if (counted < allowed) {
        offenders.push(`${rel}: ${allowed - counted} registered notice(s) missing — drop the stale audit row`)
      }
    }
    expect(
      offenders,
      'source carries no comments except tool directives and registered third-party license and attribution notices; comment-like text inside JSX must be a string expression',
    ).toEqual([])
  })

  it('carries no history narration in comments', () => {
    const offenders: string[] = []
    for (const { rel, span } of REPOSITORY_SPANS) {
      for (const { pattern, label } of BANNED_PATTERNS) {
        if (pattern.test(span.text)) {
          offenders.push(`${rel}: [${label}] ${span.text.replace(/\s+/g, ' ').slice(0, 120)}`)
          break
        }
      }
    }
    expect(offenders, 'a comment describes the present, never a past state of the tree').toEqual([])
  })

  it('keeps every exemption and notice row live', () => {
    expectLivePaths([...EXEMPT_TREES, ...Object.keys(AUDITED_NOTICES)], 'the comment-hygiene exemptions')
  })
})
