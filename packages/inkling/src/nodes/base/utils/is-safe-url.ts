const UNSAFE_URL_CHARACTERS = new RegExp(
  `[\\u${(0).toString(16).padStart(4, '0')}-\\u${(32).toString(16).padStart(4, '0')}]`,
)

export function isSafeUrl(url: string): boolean {
  if (typeof url !== 'string') {
    return false
  }

  const trimmed = url.trim()
  if (trimmed === '') {
    return false
  }

  if (UNSAFE_URL_CHARACTERS.test(trimmed)) {
    return false
  }

  const schemeMatch = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed)
  if (!schemeMatch) {
    return true
  }

  const scheme = schemeMatch[1].toLowerCase()
  return scheme === 'http' || scheme === 'https'
}

export function isSafeMediaUrl(url: string): boolean {
  if (typeof url !== 'string') {
    return false
  }

  const trimmed = url.trim()
  if (trimmed === '') {
    return false
  }

  if (UNSAFE_URL_CHARACTERS.test(trimmed)) {
    return false
  }

  const schemeMatch = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed)
  if (!schemeMatch) {
    return true
  }

  const scheme = schemeMatch[1].toLowerCase()
  return scheme === 'http' || scheme === 'https' || scheme === 'data' || scheme === 'blob'
}
