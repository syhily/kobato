import { isWordCode, readWordAt, walkJsTokens } from '@tests/arch/js-tokens'
import { stripComments } from '@tests/arch/repo-comments'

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
