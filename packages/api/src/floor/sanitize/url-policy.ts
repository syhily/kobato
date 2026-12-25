const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:'])
const MEDIA_PROTOCOLS = new Set(['http:', 'https:', 'blob:'])
const SAFE_DATA_MEDIA =
  /^data:(?:image\/(?:png|jpeg|gif|webp|avif)|audio\/(?:mpeg|mp4|ogg|wav|webm|aac|flac)|video\/(?:mp4|webm|ogg));base64,/i
const SCHEME_RE = /^([a-z][a-z0-9+.-]*):/i

export const SAFE_RICH_TEXT_URI_REGEXP = /^(?:https?:|mailto:|tel:|\/|#|blob:)/i

function hasUnsafeCharacters(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) {
      return true
    }
  }
  return false
}

function trimmedSafeCandidate(url: unknown): string | null {
  if (typeof url !== 'string') {
    return null
  }
  const trimmed = url.trim()
  if (trimmed === '' || hasUnsafeCharacters(trimmed)) {
    return null
  }
  return trimmed
}

export function isSafeUrl(url: unknown): boolean {
  const trimmed = trimmedSafeCandidate(url)
  if (trimmed === null) {
    return false
  }
  const match = SCHEME_RE.exec(trimmed)
  if (match === null) {
    return true
  }
  return LINK_PROTOCOLS.has(`${match[1].toLowerCase()}:`)
}

export function isSafeMediaUrl(url: unknown): boolean {
  const trimmed = trimmedSafeCandidate(url)
  if (trimmed === null) {
    return false
  }
  if (SAFE_DATA_MEDIA.test(trimmed)) {
    return true
  }
  const match = SCHEME_RE.exec(trimmed)
  if (match === null) {
    return true
  }
  return MEDIA_PROTOCOLS.has(`${match[1].toLowerCase()}:`)
}

export function sanitizeUrl(url: string, fallback = '#'): string {
  if (isSafeUrl(url)) {
    return url.trim()
  }
  return fallback
}
