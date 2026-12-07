import type { ResourceRepresentation } from '@kobato/api/contracts/primitives'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { brandingVersionSuffix } from '@kobato/api/floor/settings/presentation'
import { PUBLIC_REVALIDATED_CACHE_CONTROL } from '@kobato/api/floor/utils/cache-control'
import { contentEtag } from '@kobato/api/floor/utils/etag'
import { notModifiedVerdict } from '@kobato/api/floor/utils/resource-verdict'

import { unwrapResource } from '@/server/unwrap'

const MANIFEST_CACHE_CONTROL = 'public, no-cache'
const REDIRECT_CACHE_CONTROL = 'public, max-age=86400, s-maxage=604800, immutable'
const DEFAULT_MANIFEST_NAME = 'Site'
const MANIFEST_CONTENT_TYPE = 'application/json; charset=utf-8'
const ROBOTS_CONTENT_TYPE = 'text/plain; charset=utf-8'

export function tagsRedirectResponse(): Response {
  return new Response(null, {
    status: 301,
    headers: {
      'Cache-Control': REDIRECT_CACHE_CONTROL,
      'Content-Type': 'text/plain; charset=UTF-8',
      Location: '/',
    },
  })
}

export function searchRedirectResponse(query: string | undefined): Response {
  const keyword = query?.trim() ?? ''
  return new Response(null, {
    status: 301,
    headers: {
      'Cache-Control': REDIRECT_CACHE_CONTROL,
      'Content-Type': 'text/plain; charset=UTF-8',
      Location: keyword ? `/search/${encodeURIComponent(keyword)}` : '/',
    },
  })
}

export async function robotsTxtResponse(bundle: BlogSettingsBundle | null): Promise<Response> {
  const custom = bundle?.assets?.branding?.robotsTxt
  let body: string
  if (typeof custom === 'string' && custom.length > 0) {
    body = custom
  } else {
    const website = bundle?.siteIdentity?.website ?? ''
    body = website ? `User-agent: *\nAllow: /\nSitemap: ${website}/sitemap.xml` : 'User-agent: *\nAllow: /\n'
  }
  return unwrapResource(
    Promise.resolve({
      kind: 'ok',
      body,
      contentType: ROBOTS_CONTENT_TYPE,
      cacheControl: PUBLIC_REVALIDATED_CACHE_CONTROL,
      contentLanguage: null,
    }),
  )
}

export async function manifestResponse(
  bundle: BlogSettingsBundle | null,
  locale: string,
  ifNoneMatch: string | undefined,
): Promise<Response> {
  const siteIdentity = bundle?.siteIdentity
  const name = siteIdentity?.title || DEFAULT_MANIFEST_NAME
  const branding = bundle?.assets?.branding
  const body = JSON.stringify({
    name,
    short_name: name,
    lang: locale,
    icons: [
      {
        src: `/images/icon-192.png${brandingVersionSuffix(branding?.icon192)}`,
        type: 'image/png',
        sizes: '192x192',
      },
      {
        src: `/images/icon-512.png${brandingVersionSuffix(branding?.icon512)}`,
        type: 'image/png',
        sizes: '512x512',
      },
    ],
    display: 'standalone',
    theme_color: '#ffffff',
    background_color: '#ffffff',
  })
  const representation: ResourceRepresentation = {
    contentType: MANIFEST_CONTENT_TYPE,
    cacheControl: MANIFEST_CACHE_CONTROL,
    contentLanguage: locale,
  }
  const etag = await contentEtag(body)
  return unwrapResource(
    Promise.resolve(
      notModifiedVerdict(ifNoneMatch, etag, representation) ?? { kind: 'ok', ...representation, etag, body },
    ),
  )
}
