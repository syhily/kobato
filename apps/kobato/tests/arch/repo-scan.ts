import type { Dirent } from 'node:fs'

import { REPO_ROOT } from '@kobato/test/repo-root'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, isAbsolute, join, relative, sep } from 'node:path'
import { expect } from 'vitest'

const DEFAULT_EXTENSIONS: readonly string[] = ['.ts', '.tsx', '.mts']

interface WalkOptions {
  readonly extensions?: readonly string[] | null
  readonly filter?: (file: string) => boolean
  readonly ignore?: ReadonlySet<string>
  readonly missing?: 'skip'
}

interface ListDirectoriesOptions {
  readonly ignore?: ReadonlySet<string>
  readonly missing?: 'skip'
}

interface AuditedEdgeDiff {
  readonly unexpected: Array<{ key: string; sites: readonly string[] }>
  readonly stale: Array<{ from: string; to: string }>
}

interface StrippedSource {
  readonly mtimeMs: number
  readonly size: number
  readonly source: string
}

export type CommentSyntax = 'js' | 'css' | 'rust' | 'shell' | 'toml' | 'systemd'

export interface CommentSpan {
  readonly start: number
  readonly end: number
  readonly line: number
  readonly text: string
}

interface RawCommentSpan {
  readonly start: number
  readonly end: number
  readonly kind: 'line' | 'block'
}

const REGEX_PRECEDERS: ReadonlySet<string> = new Set('(,=:[!&|?{};+-*%^~>')

const URL_SCHEMES: ReadonlySet<string> = new Set(['http', 'https', 'ws', 'wss', 'ftp'])

const KEYWORDS_BEFORE_REGEX: ReadonlySet<string> = new Set([
  'return',
  'typeof',
  'instanceof',
  'in',
  'of',
  'new',
  'delete',
  'void',
  'case',
  'do',
  'else',
  'yield',
  'await',
  'throw',
])

function isWordCode(code: number): boolean {
  return (
    code === 95 ||
    code === 36 ||
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122)
  )
}

type JsToken =
  | { readonly kind: 'comment'; readonly start: number; readonly end: number; readonly block: boolean }
  | { readonly kind: 'string' | 'templateChunk' | 'regex' | 'word'; readonly start: number; readonly end: number }

function walkJsTokens(source: string, visit: (token: JsToken) => number | undefined): void {
  const length = source.length
  let i = 0
  let prevCode = -1
  let prevAt = -1
  let inTemplate = false
  const templateStack: number[] = []
  const wordBefore = (at: number): string => {
    let start = at
    while (start > 0 && isWordCode(source.charCodeAt(start - 1))) {
      start -= 1
    }
    return source.slice(start, at)
  }
  const advance = (end: number): void => {
    i = end
    prevCode = source.charCodeAt(end - 1)
    prevAt = end - 1
  }
  while (i < length) {
    const code = source.charCodeAt(i)
    if (inTemplate) {
      let j = i
      while (j < length) {
        const chunkCode = source.charCodeAt(j)
        if (chunkCode === 92) {
          j += 2
          continue
        }
        if (chunkCode === 96 || (chunkCode === 36 && source.charCodeAt(j + 1) === 123)) {
          break
        }
        j += 1
      }
      const opensInterpolation = source.charCodeAt(j) === 36 && source.charCodeAt(j + 1) === 123
      if (opensInterpolation) {
        templateStack.push(0)
      }
      inTemplate = false
      const end = opensInterpolation ? j + 2 : Math.min(j + 1, length)
      visit({ kind: 'templateChunk', start: i, end })
      advance(end)
      continue
    }
    if (code === 32 || (code >= 9 && code <= 13) || (code > 127 && /\s/.test(source[i]))) {
      i += 1
      continue
    }
    if (code === 47) {
      const nextCode = source.charCodeAt(i + 1)
      if (nextCode === 47) {
        if (prevCode === 58 && URL_SCHEMES.has(wordBefore(i - 1))) {
          advance(i + 2)
          continue
        }
        let j = i + 2
        while (j < length && source.charCodeAt(j) !== 10) {
          j += 1
        }
        visit({ kind: 'comment', start: i, end: j, block: false })
        i = j
        continue
      }
      if (nextCode === 42) {
        let j = i + 2
        while (j < length && !(source.charCodeAt(j) === 42 && source.charCodeAt(j + 1) === 47)) {
          j += 1
        }
        j = Math.min(j + 2, length)
        visit({ kind: 'comment', start: i, end: j, block: true })
        i = j
        continue
      }
      const regexAllowed =
        prevAt < 0 ||
        REGEX_PRECEDERS.has(source[prevAt]) ||
        (isWordCode(prevCode) && KEYWORDS_BEFORE_REGEX.has(wordBefore(prevAt + 1)))
      if (regexAllowed) {
        const slash = i
        let inClass = false
        let closed = false
        let j = i + 1
        while (j < length) {
          const c = source.charCodeAt(j)
          if (c === 92) {
            j += 2
            continue
          }
          if (c === 10) {
            break
          }
          if (c === 91) {
            inClass = true
          } else if (c === 93) {
            inClass = false
          } else if (c === 47 && !inClass) {
            closed = true
            break
          }
          j += 1
        }
        if (closed) {
          const end = Math.min(j + 1, length)
          visit({ kind: 'regex', start: i, end })
          advance(end)
          continue
        }
        advance(slash + 1)
        continue
      }
      advance(i + 1)
      continue
    }
    if (code === 34 || code === 39) {
      let j = i + 1
      let closed = -1
      while (j < length) {
        const c = source.charCodeAt(j)
        if (c === 92) {
          j += 2
          continue
        }
        if (c === code) {
          closed = j
          break
        }
        if (c === 10) {
          break
        }
        j += 1
      }
      if (closed !== -1) {
        visit({ kind: 'string', start: i, end: closed + 1 })
        advance(closed + 1)
        continue
      }
      advance(i + 1)
      continue
    }
    if (code === 96) {
      inTemplate = true
      advance(i + 1)
      continue
    }
    if (code === 123) {
      if (templateStack.length > 0) {
        templateStack[templateStack.length - 1] += 1
      }
      advance(i + 1)
      continue
    }
    if (code === 125) {
      if (templateStack.length > 0 && templateStack[templateStack.length - 1] === 0) {
        templateStack.pop()
        inTemplate = true
        i += 1
        continue
      }
      if (templateStack.length > 0) {
        templateStack[templateStack.length - 1] -= 1
      }
      advance(i + 1)
      continue
    }
    if (isWordCode(code)) {
      const end = readWordAt(source, i)
      const skip = visit({ kind: 'word', start: i, end })
      if (typeof skip === 'number') {
        advance(skip)
        continue
      }
      advance(end)
      continue
    }
    advance(i + 1)
  }
}

function scanJsSpans(source: string): RawCommentSpan[] {
  const spans: RawCommentSpan[] = []
  walkJsTokens(source, (token) => {
    if (token.kind === 'comment') {
      spans.push({ start: token.start, end: token.end, kind: token.block ? 'block' : 'line' })
    }
  })
  return spans
}

function scanCssSpans(source: string): RawCommentSpan[] {
  const spans: RawCommentSpan[] = []
  let i = 0
  while (i < source.length) {
    const char = source[i]
    if (char === '"' || char === "'") {
      let j = i + 1
      while (j < source.length && source[j] !== char) {
        if (source[j] === '\\') {
          j += 1
        }
        j += 1
      }
      i = j + 1
      continue
    }
    if (char === '/' && source[i + 1] === '*') {
      const start = i
      const close = source.indexOf('*/', i + 2)
      const end = close === -1 ? source.length : close + 2
      spans.push({ start, end, kind: 'block' })
      i = end
      continue
    }
    i += 1
  }
  return spans
}

function scanRustSpans(source: string): RawCommentSpan[] {
  const spans: RawCommentSpan[] = []
  const length = source.length
  let i = 0
  while (i < length) {
    const char = source[i]
    if ((char === 'r' || char === 'b') && !isWordCode(source.charCodeAt(i - 1))) {
      let k = i + (char === 'b' ? 1 : 0)
      if (source[k] === 'r') {
        let hashes = 0
        k += 1
        while (source[k] === '#') {
          hashes += 1
          k += 1
        }
        if (source[k] === '"' && k - i === (char === 'b' ? 2 : 1) + hashes) {
          const closer = `"${'#'.repeat(hashes)}`
          const closeAt = source.indexOf(closer, k + 1)
          i = closeAt === -1 ? length : closeAt + closer.length
          continue
        }
      }
    }
    if (char === '"') {
      let j = i + 1
      while (j < length && source[j] !== '"') {
        if (source[j] === '\\') {
          j += 1
        }
        j += 1
      }
      i = j + 1
      continue
    }
    if (char === "'") {
      let j = i + 1
      if (source[j] === '\\') {
        j += 2
      } else {
        j += 1
      }
      if (source[j] === "'") {
        i = j + 1
        continue
      }
      i += 1
      continue
    }
    if (char === '/' && source[i + 1] === '/') {
      const start = i
      while (i < length && source[i] !== '\n') {
        i += 1
      }
      spans.push({ start, end: i, kind: 'line' })
      continue
    }
    if (char === '/' && source[i + 1] === '*') {
      const start = i
      let depth = 1
      i += 2
      while (i < length && depth > 0) {
        if (source[i] === '/' && source[i + 1] === '*') {
          depth += 1
          i += 2
        } else if (source[i] === '*' && source[i + 1] === '/') {
          depth -= 1
          i += 2
        } else {
          i += 1
        }
      }
      spans.push({ start, end: i, kind: 'block' })
      continue
    }
    i += 1
  }
  return spans
}

function shellHeredocToken(line: string, start: number): { readonly delimiter: string; readonly end: number } | null {
  let k = start
  let delimiter: string
  if (line[k] === "'" || line[k] === '"') {
    const quote = line[k]
    k += 1
    const begin = k
    while (k < line.length && line[k] !== quote) {
      k += 1
    }
    if (k >= line.length) {
      return null
    }
    delimiter = line.slice(begin, k)
    k += 1
  } else {
    if (line[k] === '\\') {
      k += 1
    }
    const begin = k
    while (k < line.length && /\S/.test(line[k])) {
      k += 1
    }
    delimiter = line.slice(begin, k)
  }
  if (delimiter.length === 0) {
    return null
  }
  return { delimiter, end: k }
}

function scanShellSpans(source: string): RawCommentSpan[] {
  const spans: RawCommentSpan[] = []
  const lines = source.split('\n')
  let offset = 0
  let quote: string | null = null
  const heredocs: string[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (heredocs.length > 0) {
      if (line.trim() === heredocs[0]) {
        heredocs.shift()
      }
      offset += line.length + 1
      continue
    }
    let k = 0
    while (k < line.length) {
      const char = line[k]
      if (quote !== null) {
        if (quote === '"' && char === '\\') {
          k += 2
          continue
        }
        if (char === quote) {
          quote = null
        }
        k += 1
        continue
      }
      if (char === '<' && line[k + 1] === '<') {
        if (line[k + 2] === '<') {
          k += 3
          continue
        }
        let tokenStart = k + 2
        if (line[tokenStart] === '-') {
          tokenStart += 1
        }
        while (tokenStart < line.length && /\s/.test(line[tokenStart])) {
          tokenStart += 1
        }
        const token = shellHeredocToken(line, tokenStart)
        if (token !== null) {
          heredocs.push(token.delimiter)
          k = token.end
          continue
        }
      }
      if (char === '#' && (k === 0 || /\s/.test(line[k - 1]) || ';|&()'.includes(line[k - 1]))) {
        if (index === 0 && k === 0 && line[1] === '!') {
          k += 1
          continue
        }
        spans.push({ start: offset + k, end: offset + line.length, kind: 'line' })
        break
      }
      if (char === "'" || char === '"') {
        quote = char
      }
      k += 1
    }
    offset += line.length + 1
  }
  return spans
}

function scanSystemdSpans(source: string): RawCommentSpan[] {
  const spans: RawCommentSpan[] = []
  const lines = source.split('\n')
  let offset = 0
  for (const line of lines) {
    const first = line.length - line.trimStart().length
    if (line[first] === '#' || line[first] === ';') {
      spans.push({ start: offset + first, end: offset + line.length, kind: 'line' })
    }
    offset += line.length + 1
  }
  return spans
}

function scanTomlSpans(source: string): RawCommentSpan[] {
  const spans: RawCommentSpan[] = []
  const lines = source.split('\n')
  let offset = 0
  let multi: 'basic' | 'literal' | null = null
  for (const line of lines) {
    let k = 0
    while (k < line.length) {
      const char = line[k]
      if (multi === 'basic') {
        if (char === '\\') {
          k += 2
          continue
        }
        if (char === '"' && line.slice(k, k + 3) === '"""') {
          multi = null
          k += 3
          continue
        }
        k += 1
        continue
      }
      if (multi === 'literal') {
        if (char === "'" && line.slice(k, k + 3) === "'''") {
          multi = null
          k += 3
          continue
        }
        k += 1
        continue
      }
      if (char === '"' && line.slice(k, k + 3) === '"""') {
        multi = 'basic'
        k += 3
        continue
      }
      if (char === "'" && line.slice(k, k + 3) === "'''") {
        multi = 'literal'
        k += 3
        continue
      }
      if (char === '"') {
        let j = k + 1
        while (j < line.length && line[j] !== '"') {
          if (line[j] === '\\') {
            j += 2
          } else {
            j += 1
          }
        }
        k = j >= line.length ? line.length : j + 1
        continue
      }
      if (char === "'") {
        let j = k + 1
        while (j < line.length && line[j] !== "'") {
          j += 1
        }
        k = j >= line.length ? line.length : j + 1
        continue
      }
      if (char === '#') {
        spans.push({ start: offset + k, end: offset + line.length, kind: 'line' })
        break
      }
      k += 1
    }
    offset += line.length + 1
  }
  return spans
}

export function commentSpans(source: string, syntax: CommentSyntax): CommentSpan[] {
  const raw =
    syntax === 'js'
      ? scanJsSpans(source)
      : syntax === 'css'
        ? scanCssSpans(source)
        : syntax === 'rust'
          ? scanRustSpans(source)
          : syntax === 'shell'
            ? scanShellSpans(source)
            : syntax === 'toml'
              ? scanTomlSpans(source)
              : scanSystemdSpans(source)
  const lead = syntax === 'shell' || syntax === 'toml' || syntax === 'systemd' ? 1 : 2
  let line = 1
  let at = 0
  const spans: CommentSpan[] = []
  for (const span of raw) {
    for (let index = at; index < span.start; index += 1) {
      if (source[index] === '\n') {
        line += 1
      }
    }
    at = span.start
    const tail = span.kind === 'line' ? 0 : 2
    spans.push({
      start: span.start,
      end: span.end,
      line,
      text: source.slice(span.start + lead, span.end - tail),
    })
  }
  return spans
}

export function stripComments(source: string): string {
  let stripped = ''
  let at = 0
  for (const span of commentSpans(source, 'js')) {
    stripped += source.slice(at, span.start)
    at = span.end
  }
  return stripped + source.slice(at)
}

export function importSpecifiers(source: string): string[] {
  const specifiers: string[] = []
  const specifierRe = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+|\bvi\.mock\(\s*)['"]([^'"]+)['"]/g
  for (const match of source.matchAll(specifierRe)) {
    specifiers.push(match[1])
  }
  return specifiers
}

export interface ImportOccurrence {
  readonly specifier: string
  readonly value: boolean
  readonly typeOnly: boolean
  readonly clause: string | null
  readonly text: string
}

const TYPE_CLAUSE_PREFIX = /^type[\s{*]/

const TYPE_BINDING_PREFIX = /^type\s+(?:[\w$]+|'[^']*'|"[^"]*")(\s+as\s+[\w$]+)?$/

const CLAUSE_TERMINATOR_CODES: ReadonlySet<number> = new Set([40, 41, 46, 59, 61, 91])

function skipWhitespaceAt(source: string, at: number): number {
  let j = at
  while (j < source.length && /\s/.test(source[j]!)) {
    j += 1
  }
  return j
}

function readWordAt(source: string, at: number): number {
  let end = at
  while (end < source.length && isWordCode(source.charCodeAt(end))) {
    end += 1
  }
  return end
}

function readQuotedSpecifier(source: string, at: number): { specifier: string; end: number } | null {
  const quote = source.charCodeAt(at)
  let j = at + 1
  while (j < source.length) {
    const code = source.charCodeAt(j)
    if (code === 92) {
      j += 2
      continue
    }
    if (code === 10) {
      return null
    }
    if (code === quote) {
      if (j === at + 1) {
        return null
      }
      return { specifier: source.slice(at + 1, j), end: j + 1 }
    }
    j += 1
  }
  return null
}

function precededByTypeof(source: string, at: number): boolean {
  let j = at - 1
  while (j >= 0 && /\s/.test(source[j]!)) {
    j -= 1
  }
  const wordEnd = j + 1
  while (j >= 0 && isWordCode(source.charCodeAt(j))) {
    j -= 1
  }
  return source.slice(j + 1, wordEnd) === 'typeof'
}

function matchingParenEnd(source: string, openAt: number): number {
  let depth = 0
  let j = openAt
  while (j < source.length) {
    const code = source.charCodeAt(j)
    if (code === 34 || code === 39) {
      const quoted = readQuotedSpecifier(source, j)
      if (quoted === null) {
        return -1
      }
      j = quoted.end
      continue
    }
    if (code === 40) {
      depth += 1
    } else if (code === 41) {
      depth -= 1
      if (depth === 0) {
        return j
      }
    }
    j += 1
  }
  return -1
}

interface FromMatch {
  readonly clause: string
  readonly specifier: string
  readonly end: number
}

function scanForFrom(source: string, start: number): FromMatch | null {
  let depth = 0
  let j = start
  while (j < source.length) {
    const code = source.charCodeAt(j)
    if (code === 34 || code === 39) {
      const quoted = readQuotedSpecifier(source, j)
      if (quoted === null) {
        return null
      }
      j = quoted.end
      continue
    }
    if (code === 96) {
      let k = j + 1
      while (k < source.length && source.charCodeAt(k) !== 96) {
        k += source.charCodeAt(k) === 92 ? 2 : 1
      }
      j = k + 1
      continue
    }
    if (code === 123) {
      depth += 1
      j += 1
      continue
    }
    if (code === 125) {
      depth -= 1
      if (depth < 0) {
        return null
      }
      j += 1
      continue
    }
    if (depth === 0) {
      if (CLAUSE_TERMINATOR_CODES.has(code)) {
        return null
      }
      if (isWordCode(code) && (j === 0 || !isWordCode(source.charCodeAt(j - 1)))) {
        const wordEnd = readWordAt(source, j)
        const word = source.slice(j, wordEnd)
        if (word === 'import' || word === 'export') {
          return null
        }
        if (word === 'from') {
          const quoteAt = skipWhitespaceAt(source, wordEnd)
          const quoteCode = source.charCodeAt(quoteAt)
          if (quoteCode === 34 || quoteCode === 39) {
            const quoted = readQuotedSpecifier(source, quoteAt)
            if (quoted !== null) {
              return { clause: source.slice(start, j), specifier: quoted.specifier, end: quoted.end }
            }
          }
        }
        j = wordEnd
        continue
      }
    }
    j += 1
  }
  return null
}

function classifyImportClause(clause: string): { value: boolean; typeOnly: boolean } {
  const trimmed = clause.trim()
  if (TYPE_CLAUSE_PREFIX.test(trimmed)) {
    return { value: false, typeOnly: true }
  }
  const braced = /^\{([\s\S]*)\}$/.exec(trimmed)
  if (braced !== null) {
    const bindings = braced[1]!
      .split(',')
      .map((binding) => binding.trim())
      .filter((binding) => binding !== '')
    const allType = bindings.length > 0 && bindings.every((binding) => TYPE_BINDING_PREFIX.test(binding))
    return allType ? { value: false, typeOnly: true } : { value: true, typeOnly: false }
  }
  return { value: true, typeOnly: false }
}

function parseImportAt(
  source: string,
  start: number,
  keywordEnd: number,
): { occurrence: ImportOccurrence; next: number } | null {
  const cursor = skipWhitespaceAt(source, keywordEnd)
  const code = source.charCodeAt(cursor)
  if (code === 34 || code === 39) {
    const quoted = readQuotedSpecifier(source, cursor)
    if (quoted === null) {
      return null
    }
    return {
      occurrence: {
        specifier: quoted.specifier,
        value: true,
        typeOnly: false,
        clause: null,
        text: source.slice(start, quoted.end),
      },
      next: quoted.end,
    }
  }
  if (code === 40) {
    const innerAt = skipWhitespaceAt(source, cursor + 1)
    const innerCode = source.charCodeAt(innerAt)
    if (innerCode !== 34 && innerCode !== 39) {
      return null
    }
    const quoted = readQuotedSpecifier(source, innerAt)
    if (quoted === null) {
      return null
    }
    const closeAt = matchingParenEnd(source, cursor)
    const end = closeAt === -1 ? quoted.end : closeAt + 1
    const typeOnly = precededByTypeof(source, start)
    return {
      occurrence: {
        specifier: quoted.specifier,
        value: !typeOnly,
        typeOnly,
        clause: null,
        text: source.slice(start, end),
      },
      next: end,
    }
  }
  const from = scanForFrom(source, cursor)
  if (from === null || from.clause.trim() === '') {
    return null
  }
  return {
    occurrence: {
      specifier: from.specifier,
      ...classifyImportClause(from.clause),
      clause: from.clause,
      text: source.slice(start, from.end),
    },
    next: from.end,
  }
}

function parseExportAt(
  source: string,
  start: number,
  keywordEnd: number,
): { occurrence: ImportOccurrence; next: number } | null {
  const cursor = skipWhitespaceAt(source, keywordEnd)
  const code = source.charCodeAt(cursor)
  let scanStart = cursor
  let typeOnly = false
  if (code === 123 || code === 42) {
    scanStart = cursor
  } else if (isWordCode(code)) {
    const wordEnd = readWordAt(source, cursor)
    if (source.slice(cursor, wordEnd) !== 'type') {
      return null
    }
    typeOnly = true
    scanStart = skipWhitespaceAt(source, wordEnd)
    const nextCode = source.charCodeAt(scanStart)
    if (nextCode !== 123 && nextCode !== 42) {
      return null
    }
  } else {
    return null
  }
  const from = scanForFrom(source, scanStart)
  if (from === null || from.clause.trim() === '') {
    return null
  }
  const kinds = typeOnly ? { value: false, typeOnly: true } : classifyImportClause(from.clause)
  return {
    occurrence: {
      specifier: from.specifier,
      ...kinds,
      clause: from.clause,
      text: source.slice(start, from.end),
    },
    next: from.end,
  }
}

export function importDeclarations(source: string): ImportOccurrence[] {
  const stripped = stripComments(source)
  const occurrences: ImportOccurrence[] = []
  walkJsTokens(stripped, (token) => {
    if (token.kind !== 'word') {
      return
    }
    const word = stripped.slice(token.start, token.end)
    const parsed =
      word === 'import'
        ? parseImportAt(stripped, token.start, token.end)
        : word === 'export'
          ? parseExportAt(stripped, token.start, token.end)
          : null
    if (parsed === null) {
      return
    }
    occurrences.push(parsed.occurrence)
    return parsed.next
  })
  return occurrences
}

export function readRaw(relPath: string): string {
  return readFileSync(join(REPO_ROOT, relPath), 'utf8')
}

const strippedSources = new Map<string, StrippedSource>()

export function readSource(relPath: string): string {
  const stats = statSync(join(REPO_ROOT, relPath), { throwIfNoEntry: false })
  const mtimeMs = stats?.mtimeMs ?? 0
  const size = stats?.size ?? 0
  const cached = strippedSources.get(relPath)
  if (cached?.mtimeMs === mtimeMs && cached?.size === size) {
    return cached.source
  }
  const source = stripComments(readRaw(relPath))
  strippedSources.set(relPath, { mtimeMs, size, source })
  return source
}

export function countOccurrences(source: string, needle: string): number {
  return source.split(needle).length - 1
}

export function pathExists(relPath: string): boolean {
  return statSync(join(REPO_ROOT, relPath), { throwIfNoEntry: false }) !== undefined
}

export function expectLivePaths(paths: readonly string[], what: string): void {
  const missing = paths.filter((path) => !pathExists(path))
  expect(
    missing,
    `${what}: these paths are gone from the repository — drop the stale row${missing.length === 1 ? '' : 's'}`,
  ).toEqual([])
}

export const VCS_IGNORE_DIRS: ReadonlySet<string> = new Set(['node_modules', '.git'])

export const BUILD_IGNORE_DIRS: ReadonlySet<string> = new Set(['build', 'dist'])

export const GENERATED_IGNORE_DIRS: ReadonlySet<string> = new Set(['.react-router'])

export const COVERAGE_IGNORE_DIRS: ReadonlySet<string> = new Set(['coverage', 'tmp'])

function unionIgnoreDirs(...parts: readonly (ReadonlySet<string> | readonly string[])[]): ReadonlySet<string> {
  const names = new Set<string>()
  for (const part of parts) {
    for (const name of part) {
      names.add(name)
    }
  }
  return names
}

export const REPOSITORY_WALK_IGNORE_DIRS: ReadonlySet<string> = unionIgnoreDirs(VCS_IGNORE_DIRS, GENERATED_IGNORE_DIRS)

export const WORKSPACE_WALK_IGNORE_DIRS: ReadonlySet<string> = unionIgnoreDirs(
  VCS_IGNORE_DIRS,
  BUILD_IGNORE_DIRS,
  GENERATED_IGNORE_DIRS,
)

export const INSTRUCTION_WALK_IGNORE_DIRS: ReadonlySet<string> = unionIgnoreDirs(VCS_IGNORE_DIRS, BUILD_IGNORE_DIRS)

export const PRODUCTION_WALK_IGNORE_DIRS: ReadonlySet<string> = unionIgnoreDirs(
  ['node_modules'],
  BUILD_IGNORE_DIRS,
  COVERAGE_IGNORE_DIRS,
  GENERATED_IGNORE_DIRS,
)

export const SRC_WALK_IGNORE_DIRS: ReadonlySet<string> = unionIgnoreDirs(
  VCS_IGNORE_DIRS,
  BUILD_IGNORE_DIRS,
  ['.react-router', '.source', '.vite'],
  ['.cache', 'target', 'dist-sea'],
  COVERAGE_IGNORE_DIRS,
)

export const MONOREPO_WALK_IGNORE_DIRS: ReadonlySet<string> = unionIgnoreDirs(
  VCS_IGNORE_DIRS,
  BUILD_IGNORE_DIRS,
  ['.react-router', '.source', '.vite', '.next', '.vite-hooks'],
  ['.cache', '.turbo'],
  COVERAGE_IGNORE_DIRS,
  ['.worktrees', '.idea', '.history'],
)

export function walkFiles(root: string, options: WalkOptions = {}): string[] {
  const extensions = options.extensions === undefined ? DEFAULT_EXTENSIONS : options.extensions
  const absolute = isAbsolute(root) ? root : join(REPO_ROOT, root)
  const files: string[] = []
  const visit = (dir: string): void => {
    let entries: Dirent[]
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch (error) {
      if (options.missing !== 'skip') {
        throw error
      }
      return
    }
    for (const entry of entries) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (options.ignore?.has(entry.name)) {
          continue
        }
        visit(full)
      } else if (
        entry.isFile() &&
        (extensions === null || extensions.some((extension) => entry.name.endsWith(extension)))
      ) {
        files.push(full)
      }
    }
  }
  const stats = statSync(absolute, { throwIfNoEntry: false })
  if (stats === undefined) {
    if (options.missing === 'skip') {
      return []
    }
    throw new Error(`walkFiles expected an existing root: ${root}`)
  }
  if (stats.isFile()) {
    if (extensions === null || extensions.some((extension) => basename(absolute).endsWith(extension))) {
      files.push(absolute)
    }
  } else {
    visit(absolute)
  }
  return files
    .map((file) => relative(REPO_ROOT, file).split(sep).join('/'))
    .filter((file) => options.filter?.(file) ?? true)
    .sort()
}

export function listDirectories(root: string, options: ListDirectoriesOptions = {}): string[] {
  const absolute = isAbsolute(root) ? root : join(REPO_ROOT, root)
  const directories: string[] = []
  const visit = (dir: string): void => {
    let entries: Dirent[]
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch (error) {
      if (options.missing !== 'skip') {
        throw error
      }
      return
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || options.ignore?.has(entry.name)) {
        continue
      }
      const full = join(dir, entry.name)
      directories.push(full)
      visit(full)
    }
  }
  const stats = statSync(absolute, { throwIfNoEntry: false })
  if (stats === undefined) {
    if (options.missing === 'skip') {
      return []
    }
    throw new Error(`listDirectories expected an existing root: ${root}`)
  }
  if (stats.isFile()) {
    throw new Error(`listDirectories expected a directory root: ${root}`)
  }
  visit(absolute)
  return directories.map((file) => relative(REPO_ROOT, file).split(sep).join('/')).sort()
}

export function diffAuditedEdges(
  actual: ReadonlyMap<string, readonly string[]>,
  allowlist: Record<string, readonly string[]>,
  keyOf: (from: string, to: string) => string,
): AuditedEdgeDiff {
  const allowlisted = new Set(
    Object.entries(allowlist).flatMap(([from, targets]) => targets.map((to) => keyOf(from, to))),
  )
  const unexpected: AuditedEdgeDiff['unexpected'] = []
  for (const [key, sites] of [...actual.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (!allowlisted.has(key)) {
      unexpected.push({ key, sites })
    }
  }
  const stale: AuditedEdgeDiff['stale'] = []
  for (const [from, targets] of Object.entries(allowlist)) {
    for (const to of targets) {
      if (!actual.has(keyOf(from, to))) {
        stale.push({ from, to })
      }
    }
  }
  return { unexpected, stale }
}
