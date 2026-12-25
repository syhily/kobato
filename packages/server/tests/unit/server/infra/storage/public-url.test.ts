import { EMBEDDED_FONT_ROUTE_PREFIX, STORAGE_ROUTE_PREFIX } from '@kobato/api/floor/assets/asset-url'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { DomainError } from '@kobato/server/infra/http/errors'
import {
  parseAssetUrl,
  publicBaseUrl,
  resolveAssetUrl,
  safeResolveAssetUrl,
  type AssetUrlSettings,
} from '@kobato/server/infra/storage/public-url'
import { assertInstance, assertString } from '@kobato/server/tests/utils/assert'
import { beforeEach, describe, expect, it } from 'vitest'

function captureError(fn: () => void): unknown {
  try {
    fn()
    return null
  } catch (error) {
    return error
  }
}

const SITE = 'https://site.example.com'
const HASH = 'a'.repeat(64)

function seedSettings(
  overrides: { assetHost?: string; storageEnabled?: boolean; website?: string } = {},
): AssetUrlSettings {
  return {
    ...TEST_BLOG_SETTINGS_BUNDLE,
    siteIdentity: {
      ...TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!,
      website: assertString(overrides.website === undefined ? 'https://site.example.com' : overrides.website),
    },
    assets: {
      ...TEST_BLOG_SETTINGS_BUNDLE.assets!,
      asset: { scheme: 'https', host: overrides.assetHost ?? 'cdn.example.com' },
      storage: {
        ...TEST_BLOG_SETTINGS_BUNDLE.assets!.storage,
        enabled: overrides.storageEnabled ?? true,
      },
    },
  }
}

let settings: AssetUrlSettings

beforeEach(() => {
  settings = seedSettings()
})

describe('publicBaseUrl', () => {
  it('derives the base URL from the assets section host', () => {
    expect(publicBaseUrl(settings)).toBe('https://cdn.example.com')
  })

  it('follows asset host updates immediately', () => {
    settings = seedSettings({ assetHost: 'assets2.example.com' })
    expect(publicBaseUrl(settings)).toBe('https://assets2.example.com')
  })

  it('keeps reporting the host-derived base when uploads are OFF (the 302 target survives the toggle)', () => {
    settings = seedSettings({ storageEnabled: false })
    expect(publicBaseUrl(settings)).toBe('https://cdn.example.com')
  })

  it('returns null when the CDN host is empty', () => {
    settings = seedSettings({ assetHost: '' })
    expect(publicBaseUrl(settings)).toBeNull()
  })
})

describe('resolveAssetUrl — site-owned URLs', () => {
  it('joins the site origin + /storage for a local asset', () => {
    expect(resolveAssetUrl(settings, 'images/2026/05/x.jpg')).toBe(
      'https://site.example.com/storage/images/2026/05/x.jpg',
    )
  })

  it('emits the same site-owned form for an s3 asset (never the CDN base)', () => {
    expect(resolveAssetUrl(settings, 'images/2026/05/x.jpg')).toBe(
      'https://site.example.com/storage/images/2026/05/x.jpg',
    )
    settings = seedSettings({ storageEnabled: false })
    expect(resolveAssetUrl(settings, 'images/2026/05/x.jpg')).toBe(
      'https://site.example.com/storage/images/2026/05/x.jpg',
    )
  })

  it('trims a leading slash on the storage path', () => {
    expect(resolveAssetUrl(settings, '/musics/a.mp3')).toBe('https://site.example.com/storage/musics/a.mp3')
  })

  it('appends ?v=<updatedAtMs> when provided', () => {
    expect(resolveAssetUrl(settings, 'images/a.jpg', 123)).toBe('https://site.example.com/storage/images/a.jpg?v=123')
  })
})

describe('resolveAssetUrl — missing-origin guard', () => {
  it('throws DomainError(503) when the site origin is empty (no relative URL)', () => {
    settings = seedSettings({ website: '' })
    expect(() => resolveAssetUrl(settings, 'images/a.jpg')).toThrow(DomainError)
    const error = captureError(() => resolveAssetUrl(settings, 'images/a.jpg'))
    expect(assertInstance(error, DomainError).descriptor).toMatchObject({
      messageKey: 'storage.error.siteUrlMissing',
    })
    expect(safeResolveAssetUrl(settings, 'images/a.jpg')).toBeNull()
  })

  it('returns null from safeResolveAssetUrl and null from publicBaseUrl when settings are absent', () => {
    expect(safeResolveAssetUrl(null, 'images/a.jpg')).toBeNull()
    expect(publicBaseUrl(null)).toBeNull()
  })
})

describe('resolveAssetUrl — route override (font options bag)', () => {
  const CSS_KEY = `fonts/${HASH}/result.css`
  const FONT_OPTIONS = { route: '/fonts/embedded/', stripPrefix: 'fonts/' }

  it('reproduces the embedded-font URL byte-for-byte', () => {
    expect(resolveAssetUrl(settings, CSS_KEY, undefined, FONT_OPTIONS)).toBe(
      `https://site.example.com/fonts/embedded/${HASH}/result.css`,
    )
  })

  it('appends ?v=<updatedAtMs> under the route override', () => {
    expect(resolveAssetUrl(settings, CSS_KEY, 123, FONT_OPTIONS)).toBe(
      `https://site.example.com/fonts/embedded/${HASH}/result.css?v=123`,
    )
  })

  it('keeps the full key when stripPrefix does not match', () => {
    expect(resolveAssetUrl(settings, 'other/x.css', undefined, FONT_OPTIONS)).toBe(
      'https://site.example.com/fonts/embedded/other/x.css',
    )
  })

  it('still throws DomainError(503) when the site origin is empty', () => {
    settings = seedSettings({ website: '' })
    expect(() => resolveAssetUrl(settings, CSS_KEY, undefined, FONT_OPTIONS)).toThrow(DomainError)
  })
})

describe('parseAssetUrl — origin-relative forms', () => {
  it('parses both route shapes', () => {
    expect(parseAssetUrl('/storage/images/2026/05/x.jpg')).toEqual({
      key: 'images/2026/05/x.jpg',
      route: STORAGE_ROUTE_PREFIX,
    })
    expect(parseAssetUrl(`/fonts/embedded/${HASH}/result.css`)).toEqual({
      key: `fonts/${HASH}/result.css`,
      route: EMBEDDED_FONT_ROUTE_PREFIX,
    })
  })

  it('strips the ?v= cache-buster and any other query/fragment', () => {
    expect(parseAssetUrl('/storage/images/a.jpg?v=123')).toEqual({
      key: 'images/a.jpg',
      route: STORAGE_ROUTE_PREFIX,
    })
    expect(parseAssetUrl('/storage/images/a.jpg?w=800&h=600&q=80&v=1')).toEqual({
      key: 'images/a.jpg',
      route: STORAGE_ROUTE_PREFIX,
    })
    expect(parseAssetUrl('/storage/images/a.jpg#frag')).toEqual({
      key: 'images/a.jpg',
      route: STORAGE_ROUTE_PREFIX,
    })
  })

  it('rejects paths outside the grammar', () => {
    expect(parseAssetUrl('/images/foo.jpg')).toBeNull()
    expect(parseAssetUrl('/storage/')).toBeNull()
    expect(parseAssetUrl('/fonts/embedded/abc123/result.css')).toBeNull()
    expect(parseAssetUrl('storage/images/a.jpg')).toBeNull()
  })
})

describe('parseAssetUrl — absolute forms', () => {
  it('parses an absolute URL on the given site origin', () => {
    expect(parseAssetUrl(`${SITE}/storage/images/a.jpg?v=9`, { siteOrigin: SITE })).toEqual({
      key: 'images/a.jpg',
      route: STORAGE_ROUTE_PREFIX,
    })
  })

  it('rejects absolute URLs without a site origin or anyOrigin', () => {
    expect(parseAssetUrl(`${SITE}/storage/images/a.jpg`)).toBeNull()
  })

  it('rejects absolute CDN URLs and foreign origins', () => {
    expect(parseAssetUrl('https://cdn.example.com/images/a.jpg', { siteOrigin: SITE })).toBeNull()
    expect(parseAssetUrl('https://other.example/storage/images/a.jpg', { siteOrigin: SITE })).toBeNull()
    expect(parseAssetUrl('https://cdn.example.com/storage/images/a.jpg', { siteOrigin: SITE })).toBeNull()
  })

  it('anyOrigin mode accepts the grammar on any http(s) origin (domain moves)', () => {
    expect(parseAssetUrl('https://moved.example/storage/images/a.jpg?v=1', { anyOrigin: true })).toEqual({
      key: 'images/a.jpg',
      route: STORAGE_ROUTE_PREFIX,
    })
    expect(parseAssetUrl('https://cdn.example.com/images/a.jpg', { anyOrigin: true })).toBeNull()
  })

  it('rejects malformed and non-http(s) URLs', () => {
    expect(parseAssetUrl('http://', { anyOrigin: true })).toBeNull()
    expect(parseAssetUrl('data:image/png;base64,abc', { anyOrigin: true })).toBeNull()
    expect(parseAssetUrl('ftp://site.example.com/storage/a.jpg', { anyOrigin: true })).toBeNull()
    expect(parseAssetUrl('not-a-url', { siteOrigin: SITE })).toBeNull()
  })
})

describe('parseAssetUrl — round-trip with resolveAssetUrl', () => {
  it('inverts the default /storage/ route, with and without ?v=', () => {
    const key = 'images/2026/05/x.jpg'
    for (const url of [resolveAssetUrl(settings, key), resolveAssetUrl(settings, key, 123)]) {
      expect(parseAssetUrl(url, { siteOrigin: SITE })).toEqual({ key, route: STORAGE_ROUTE_PREFIX })
    }
  })

  it('inverts the embedded-font route override', () => {
    const key = `fonts/${HASH}/result.css`
    const options = { route: '/fonts/embedded/', stripPrefix: 'fonts/' }
    for (const url of [
      resolveAssetUrl(settings, key, undefined, options),
      resolveAssetUrl(settings, key, 123, options),
    ]) {
      expect(parseAssetUrl(url, { siteOrigin: SITE })).toEqual({
        key,
        route: EMBEDDED_FONT_ROUTE_PREFIX,
      })
    }
  })
})
