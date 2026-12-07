export type JsToken =
  | { readonly kind: 'comment'; readonly start: number; readonly end: number; readonly block: boolean }
  | { readonly kind: 'string' | 'templateChunk' | 'regex' | 'word'; readonly start: number; readonly end: number }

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

export function isWordCode(code: number): boolean {
  return (
    code === 95 ||
    code === 36 ||
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122)
  )
}

export function readWordAt(source: string, at: number): number {
  let end = at
  while (end < source.length && isWordCode(source.charCodeAt(end))) {
    end += 1
  }
  return end
}

export function walkJsTokens(source: string, visit: (token: JsToken) => number | undefined): void {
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
