import { isWordCode, walkJsTokens } from '@tests/arch/js-tokens'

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
