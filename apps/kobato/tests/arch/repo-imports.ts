import { isWordCode, readWordAt, walkJsTokens } from '@tests/arch/js-tokens'
import { stripComments } from '@tests/arch/repo-comments'
import { readStrippedSource } from '@tests/arch/repo-files'

export type ImportKind = 'static' | 'side-effect' | 'dynamic' | 're-export' | 'mock' | 'unmock'

export interface ImportOccurrence {
  readonly kind: ImportKind
  readonly specifier: string
  readonly value: boolean
  readonly typeOnly: boolean
  readonly bindings: readonly string[]
  readonly clause: string | null
  readonly text: string
}

export function importSpecifiers(source: string): string[] {
  return importDeclarations(source).map((occurrence) => occurrence.specifier)
}

interface ClassifiedImports {
  readonly mtimeMs: number
  readonly size: number
  readonly occurrences: readonly ImportOccurrence[]
  readonly specifiers: readonly string[]
}

const classifiedImports = new Map<string, ClassifiedImports>()

function classifiedImportsFor(relPath: string): ClassifiedImports {
  const { mtimeMs, size, source } = readStrippedSource(relPath)
  const cached = classifiedImports.get(relPath)
  if (cached?.mtimeMs === mtimeMs && cached?.size === size) {
    return cached
  }
  const occurrences = parseImportOccurrences(source)
  const classified: ClassifiedImports = {
    mtimeMs,
    size,
    occurrences,
    specifiers: occurrences.map((occurrence) => occurrence.specifier),
  }
  classifiedImports.set(relPath, classified)
  return classified
}

export function importsOf(relPath: string): readonly ImportOccurrence[] {
  return classifiedImportsFor(relPath).occurrences
}

export function specifiersOf(relPath: string): readonly string[] {
  return classifiedImportsFor(relPath).specifiers
}

export function isHoistedImport(occurrence: ImportOccurrence): boolean {
  return occurrence.kind === 'static' || occurrence.kind === 'side-effect' || occurrence.kind === 're-export'
}

export function isRuntimeImport(occurrence: ImportOccurrence): boolean {
  return (isHoistedImport(occurrence) || occurrence.kind === 'dynamic') && occurrence.value
}

const TYPE_CLAUSE_PREFIX = /^type[\s{*]/

const TYPE_BINDING_PREFIX = /^type\s+(?:[\w$]+|'[^']*'|"[^"]*")(\s+as\s+[\w$]+)?$/

const CLAUSE_TERMINATOR_CODES: ReadonlySet<number> = new Set([40, 41, 46, 59, 61, 91])

const MOCK_METHODS: ReadonlySet<string> = new Set(['mock', 'doMock'])

const UNMOCK_METHODS: ReadonlySet<string> = new Set(['unmock', 'doUnmock'])

function skipWhitespaceAt(source: string, at: number): number {
  let j = at
  while (j < source.length && /\s/.test(source[j]!)) {
    j += 1
  }
  return j
}

function skipStringAt(source: string, at: number): number | null {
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
      return j + 1
    }
    j += 1
  }
  return null
}

function readQuotedSpecifier(source: string, at: number): { specifier: string; end: number } | null {
  const end = skipStringAt(source, at)
  if (end === null || end === at + 2) {
    return null
  }
  return { specifier: source.slice(at + 1, end - 1), end }
}

function scanTemplateAt(source: string, at: number): { end: number; interpolated: boolean } | null {
  let depth = 0
  let interpolated = false
  let j = at + 1
  while (j < source.length) {
    const code = source.charCodeAt(j)
    if (code === 92) {
      j += 2
      continue
    }
    if (code === 36 && source.charCodeAt(j + 1) === 123) {
      depth += 1
      interpolated = true
      j += 2
      continue
    }
    if (code === 123 && depth > 0) {
      depth += 1
      j += 1
      continue
    }
    if (code === 125 && depth > 0) {
      depth -= 1
      j += 1
      continue
    }
    if (code === 96) {
      if (depth === 0) {
        return { end: j + 1, interpolated }
      }
      const nested = scanTemplateAt(source, j)
      if (nested === null) {
        return null
      }
      j = nested.end
      continue
    }
    j += 1
  }
  return null
}

function readTemplateSpecifier(source: string, at: number): { specifier: string; end: number } | null {
  const scan = scanTemplateAt(source, at)
  if (scan === null || scan.interpolated) {
    return null
  }
  const specifier = source.slice(at + 1, scan.end - 1)
  if (specifier === '') {
    return null
  }
  return { specifier, end: scan.end }
}

function readSpecifierAt(source: string, at: number): { specifier: string; end: number } | null {
  const code = source.charCodeAt(at)
  if (code === 34 || code === 39) {
    return readQuotedSpecifier(source, at)
  }
  if (code === 96) {
    return readTemplateSpecifier(source, at)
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
      const stringEnd = skipStringAt(source, j)
      if (stringEnd === null) {
        return -1
      }
      j = stringEnd
      continue
    }
    if (code === 96) {
      const template = scanTemplateAt(source, j)
      if (template === null) {
        return -1
      }
      j = template.end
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
      const template = scanTemplateAt(source, j)
      if (template === null) {
        return null
      }
      j = template.end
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
          const specifier = readSpecifierAt(source, quoteAt)
          if (specifier !== null) {
            return { clause: source.slice(start, j), specifier: specifier.specifier, end: specifier.end }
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

interface ParsedClause {
  readonly value: boolean
  readonly typeOnly: boolean
  readonly bindings: readonly string[]
}

function splitNamedList(list: string): string[] {
  const entries: string[] = []
  let quote: number | null = null
  let start = 0
  for (let j = 0; j < list.length; j += 1) {
    const code = list.charCodeAt(j)
    if (quote !== null) {
      if (code === 92) {
        j += 1
      } else if (code === quote) {
        quote = null
      }
      continue
    }
    if (code === 34 || code === 39) {
      quote = code
    } else if (code === 44) {
      entries.push(list.slice(start, j))
      start = j + 1
    }
  }
  entries.push(list.slice(start))
  return entries.map((entry) => entry.trim()).filter((entry) => entry !== '')
}

function trailingWord(entry: string): string | null {
  let end = entry.length
  while (end > 0 && !isWordCode(entry.charCodeAt(end - 1))) {
    end -= 1
  }
  let start = end
  while (start > 0 && isWordCode(entry.charCodeAt(start - 1))) {
    start -= 1
  }
  return start === end ? null : entry.slice(start, end)
}

function namedBindings(entries: readonly string[]): readonly string[] {
  const bindings: string[] = []
  for (const entry of entries) {
    const binding = trailingWord(entry)
    if (binding !== null) {
      bindings.push(binding)
    }
  }
  return bindings
}

function namespaceBinding(body: string, starAt: number): string | null {
  const asAt = skipWhitespaceAt(body, starAt + 1)
  const asEnd = readWordAt(body, asAt)
  if (body.slice(asAt, asEnd) !== 'as') {
    return null
  }
  const nameAt = skipWhitespaceAt(body, asEnd)
  const nameEnd = readWordAt(body, nameAt)
  return nameEnd === nameAt ? null : body.slice(nameAt, nameEnd)
}

function parseClause(clause: string): ParsedClause {
  let body = clause.trim()
  const typeQualified = TYPE_CLAUSE_PREFIX.test(body)
  if (typeQualified) {
    body = body.replace(/^type\s*/, '').trim()
  }
  const cursor = skipWhitespaceAt(body, 0)
  const code = body.charCodeAt(cursor)
  if (code === 42) {
    const namespace = namespaceBinding(body, cursor)
    return { value: !typeQualified, typeOnly: typeQualified, bindings: namespace === null ? [] : [namespace] }
  }
  if (code === 123) {
    const entries = splitNamedList(body.slice(cursor + 1, body.lastIndexOf('}')))
    if (typeQualified) {
      return { value: false, typeOnly: true, bindings: namedBindings(entries) }
    }
    const allType = entries.length > 0 && entries.every((entry) => TYPE_BINDING_PREFIX.test(entry))
    return { value: !allType, typeOnly: allType, bindings: namedBindings(entries) }
  }
  const defaultEnd = readWordAt(body, cursor)
  const bindings: string[] = defaultEnd === cursor ? [] : [body.slice(cursor, defaultEnd)]
  const commaAt = skipWhitespaceAt(body, defaultEnd)
  if (body.charCodeAt(commaAt) === 44) {
    const rest = skipWhitespaceAt(body, commaAt + 1)
    const restCode = body.charCodeAt(rest)
    if (restCode === 42) {
      const namespace = namespaceBinding(body, rest)
      if (namespace !== null) {
        bindings.push(namespace)
      }
    } else if (restCode === 123) {
      bindings.push(...namedBindings(splitNamedList(body.slice(rest + 1, body.lastIndexOf('}')))))
    }
  }
  return { value: !typeQualified, typeOnly: typeQualified, bindings }
}

function parseImportAt(
  source: string,
  start: number,
  keywordEnd: number,
): { occurrence: ImportOccurrence; next: number } | null {
  const cursor = skipWhitespaceAt(source, keywordEnd)
  const code = source.charCodeAt(cursor)
  if (code === 34 || code === 39 || code === 96) {
    const specifier = readSpecifierAt(source, cursor)
    if (specifier === null) {
      return null
    }
    return {
      occurrence: {
        kind: 'side-effect',
        specifier: specifier.specifier,
        value: true,
        typeOnly: false,
        bindings: [],
        clause: null,
        text: source.slice(start, specifier.end),
      },
      next: specifier.end,
    }
  }
  if (code === 40) {
    const innerAt = skipWhitespaceAt(source, cursor + 1)
    const specifier = readSpecifierAt(source, innerAt)
    if (specifier === null) {
      return null
    }
    const closeAt = matchingParenEnd(source, cursor)
    const end = closeAt === -1 ? specifier.end : closeAt + 1
    const typeOnly = precededByTypeof(source, start)
    return {
      occurrence: {
        kind: 'dynamic',
        specifier: specifier.specifier,
        value: !typeOnly,
        typeOnly,
        bindings: [],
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
      kind: 'static',
      specifier: from.specifier,
      ...parseClause(from.clause),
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
  const parsedClause = typeOnly ? { value: false, typeOnly: true } : parseClause(from.clause)
  return {
    occurrence: {
      kind: 're-export',
      specifier: from.specifier,
      ...parsedClause,
      bindings: [],
      clause: from.clause,
      text: source.slice(start, from.end),
    },
    next: from.end,
  }
}

function parseMockAt(source: string, start: number, keywordEnd: number): ImportOccurrence | null {
  const dotAt = skipWhitespaceAt(source, keywordEnd)
  if (source.charCodeAt(dotAt) !== 46) {
    return null
  }
  const methodEnd = readWordAt(source, dotAt + 1)
  const method = source.slice(dotAt + 1, methodEnd)
  if (!MOCK_METHODS.has(method) && !UNMOCK_METHODS.has(method)) {
    return null
  }
  const kind: ImportKind = UNMOCK_METHODS.has(method) ? 'unmock' : 'mock'
  const openAt = skipWhitespaceAt(source, methodEnd)
  if (source.charCodeAt(openAt) !== 40) {
    return null
  }
  let cursor = skipWhitespaceAt(source, openAt + 1)
  const leadEnd = readWordAt(source, cursor)
  let wrapped = false
  if (source.slice(cursor, leadEnd) === 'await') {
    wrapped = true
    cursor = skipWhitespaceAt(source, leadEnd)
  }
  const importEnd = readWordAt(source, cursor)
  if (source.slice(cursor, importEnd) === 'import') {
    const innerOpenAt = skipWhitespaceAt(source, importEnd)
    if (source.charCodeAt(innerOpenAt) !== 40) {
      return null
    }
    const innerAt = skipWhitespaceAt(source, innerOpenAt + 1)
    const specifier = readSpecifierAt(source, innerAt)
    if (specifier === null) {
      return null
    }
    const closeAt = matchingParenEnd(source, innerOpenAt)
    if (closeAt === -1 || skipWhitespaceAt(source, specifier.end) !== closeAt) {
      return null
    }
    return {
      kind,
      specifier: specifier.specifier,
      value: true,
      typeOnly: false,
      bindings: [],
      clause: null,
      text: source.slice(start, closeAt + 1),
    }
  }
  if (wrapped) {
    return null
  }
  const specifier = readSpecifierAt(source, cursor)
  if (specifier === null) {
    return null
  }
  const after = skipWhitespaceAt(source, specifier.end)
  const afterCode = source.charCodeAt(after)
  if (afterCode !== 44 && afterCode !== 41) {
    return null
  }
  return {
    kind,
    specifier: specifier.specifier,
    value: true,
    typeOnly: false,
    bindings: [],
    clause: null,
    text: source.slice(start, specifier.end),
  }
}

function parseImportOccurrences(stripped: string): ImportOccurrence[] {
  const occurrences: ImportOccurrence[] = []
  walkJsTokens(stripped, (token) => {
    if (token.kind !== 'word') {
      return
    }
    const word = stripped.slice(token.start, token.end)
    if (word === 'vi') {
      const mock = parseMockAt(stripped, token.start, token.end)
      if (mock !== null) {
        occurrences.push(mock)
      }
      return
    }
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

export function importDeclarations(source: string): ImportOccurrence[] {
  return parseImportOccurrences(stripComments(source))
}
