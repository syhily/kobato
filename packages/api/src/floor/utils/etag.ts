import type { ResourceNotModified, ResourceRepresentation } from '@kobato/api/contracts/primitives'
export function etagHeaderMatches(header: string | null | undefined, etag: string): boolean {
  if (header === null || header === undefined) {
    return false
  }
  const target = weakComparable(etag)
  return header.split(',').some((raw) => {
    const candidate = raw.trim()
    return candidate === '*' || (candidate !== '' && weakComparable(candidate) === target)
  })
}

function weakComparable(tag: string): string {
  return tag.startsWith('W/') ? tag.slice(2) : tag
}

export async function contentEtag(content: string | Uint8Array): Promise<string> {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content
  const view =
    bytes.buffer instanceof ArrayBuffer
      ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      : Uint8Array.from(bytes)
  const digest = await crypto.subtle.digest('SHA-1', view)
  let hex = ''
  for (const byte of new Uint8Array(digest)) {
    hex += byte.toString(16).padStart(2, '0')
  }
  return `"${hex.slice(0, 32)}"`
}

export const PUBLIC_REVALIDATED_CACHE_CONTROL = 'public, max-age=3600, must-revalidate'

export function notModifiedVerdict(
  ifNoneMatch: string | null | undefined,
  etag: string,
  representation: ResourceRepresentation,
): ResourceNotModified | null {
  if (!etagHeaderMatches(ifNoneMatch, etag)) {
    return null
  }
  return { ...representation, kind: 'not-modified', etag }
}
