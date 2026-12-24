export const BRANDING_ASSET_PATHS = [
  '/favicon.svg',
  '/logo.svg',
  '/logo-dark.svg',
  '/logo-large.svg',
  '/logo-large-dark.svg',
  '/favicon.ico',
  '/apple-touch-icon.png',
  '/images/icon-192.png',
  '/images/icon-512.png',
  '/images/open-graph.png',
  '/images/blog-poster.png',
  '/images/blog-poster-dark.png',
  '/images/default-avatar.png',
  '/images/default-music-cover.png',
] as const

const BRANDING_PATH_SET: ReadonlySet<string> = new Set(BRANDING_ASSET_PATHS)

const FEED_EXACT_PATHS: ReadonlySet<string> = new Set(['/feed', '/feed/atom', '/sitemap.xml'])
const TAXONOMY_FEED_PATTERN = /^\/(?:cats|tags)\/[^/]+\/feed(?:\/atom)?$/
const PUBLIC_RESOURCE_PREFIXES = [
  '/images/og/',
  '/images/calendar/',
  '/images/avatar/',
  '/fonts/embedded/',
  '/storage/',
] as const

export const MUSIC_PROXY_PATHS = {
  cover: '/admin/music/proxy/cover',
  audio: '/admin/music/proxy/audio',
} as const

const MUSIC_PROXY_PREFIX = '/admin/music/proxy/'

export function isBrandingAssetPath(pathname: string): boolean {
  return BRANDING_PATH_SET.has(pathname)
}

export function isPublicResourcePath(pathname: string): boolean {
  if (FEED_EXACT_PATHS.has(pathname) || BRANDING_PATH_SET.has(pathname) || TAXONOMY_FEED_PATTERN.test(pathname)) {
    return true
  }
  return PUBLIC_RESOURCE_PREFIXES.some((prefix) => pathname.startsWith(prefix))
}

export function isCookieExemptResourcePath(pathname: string): boolean {
  return isPublicResourcePath(pathname) || pathname.startsWith(MUSIC_PROXY_PREFIX)
}

export function musicProxyHttpUrl(kind: 'cover' | 'audio', source: string, sourceId: string): string {
  const params = new URLSearchParams({ source, sourceId })
  return `${MUSIC_PROXY_PATHS[kind]}?${params.toString()}`
}
