import type { BrandingObjectRef, SiteAssetBranding } from '@kobato/api/floor/settings/types'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { resolveSiteAsset } from '@kobato/server/domains/media/branding/routes'
import { fetchBrandingObject } from '@kobato/server/domains/media/branding/storage'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { resetStorageBackends, setStorageBackend } from '@kobato/server/infra/storage/registry'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { makeMemoryBackend } from '@kobato/server/tests/utils/memory-storage'
import { getTestRuntime } from '@kobato/server/tests/utils/test-runtime'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const mem = makeMemoryBackend()

beforeEach(() => {
  setStorageBackend('s3', mem.backend)
  seedBranding({})
})

afterEach(() => {
  resetStorageBackends()
  mem.reset()
})

function seedBranding(branding: SiteAssetBranding): void {
  setBlogSettingsBundleForTests({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    assets: { ...TEST_BLOG_SETTINGS_BUNDLE.assets!, branding },
  })
}

function ref(etag: string, contentType: string, bytes: number): BrandingObjectRef {
  return { etag, contentType, size: bytes, updatedAt: '2024-01-01T00:00:00.000Z', driver: 's3' }
}

function seedObject(key: string, body: Buffer, contentType: string): void {
  mem.store.set(key, { body, contentType })
}

describe('resolveSiteAsset', () => {
  it('returns null for unknown paths', async () => {
    const result = await resolveSiteAsset('/unknown.png', getBlogSettingsBundleSync(), getTestRuntime())
    expect(result).toBeNull()
  })

  it('serves the custom SVG fetched from storage when an ObjectRef is configured', async () => {
    seedBranding({ faviconSvg: ref('etag-svg', 'image/svg+xml', 42) })
    seedObject('branding/favicon.svg', Buffer.from('<svg>custom</svg>', 'utf8'), 'image/svg+xml')

    const result = await resolveSiteAsset('/favicon.svg', getBlogSettingsBundleSync(), getTestRuntime())
    expect(result).not.toBeNull()
    expect(result!.contentType).toBe('image/svg+xml')
    expect(result!.etag).toBe('etag-svg')
    expect(result!.content.toString('utf8')).toBe('<svg>custom</svg>')
  })

  it('serves the custom binary fetched from storage when an ObjectRef is configured', async () => {
    seedBranding({ appleTouchIcon: ref('etag-png', 'image/png', 99) })
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    seedObject('branding/apple-touch-icon.png', png, 'image/png')

    const result = await resolveSiteAsset('/apple-touch-icon.png', getBlogSettingsBundleSync(), getTestRuntime())
    expect(result).not.toBeNull()
    expect(result!.contentType).toBe('image/png')
    expect(result!.etag).toBe('etag-png')
    expect(result!.content.equals(png)).toBe(true)
  })

  it('migrates an object stored under the legacy extensionless key', async () => {
    seedBranding({ logoSvg: ref('etag-legacy', 'image/svg+xml', 30) })
    const legacy = Buffer.from('<svg>legacy</svg>', 'utf8')
    seedObject('branding/logo-svg', legacy, 'image/svg+xml')

    const result = await resolveSiteAsset('/logo.svg', getBlogSettingsBundleSync(), getTestRuntime())
    expect(result).not.toBeNull()
    expect(result!.etag).toBe('etag-legacy')
    expect(result!.content.equals(legacy)).toBe(true)
    expect(mem.store.has('branding/logo.svg')).toBe(true)
  })

  it('falls back to default SVG when no ObjectRef configured', async () => {
    seedBranding({})

    const result = await resolveSiteAsset('/favicon.svg', getBlogSettingsBundleSync(), getTestRuntime())
    expect(result).not.toBeNull()
    expect(result!.contentType).toBe('image/svg+xml')
    expect(result!.content.length).toBeGreaterThan(0)
    expect(result!.etag).toMatch(/^[a-f0-9]{64}$/)
  })

  it('falls back to default binary when no ObjectRef configured', async () => {
    seedBranding({})

    const result = await resolveSiteAsset('/images/icon-192.png', getBlogSettingsBundleSync(), getTestRuntime())
    expect(result).not.toBeNull()
    expect(result!.contentType).toBe('image/png')
    expect(result!.content.length).toBeGreaterThan(0)
    expect(result!.etag).toMatch(/^[a-f0-9]{64}$/)
  })

  it('falls back to default when the stored object is missing', async () => {
    seedBranding({ logoSvg: ref('etag-broken', 'image/svg+xml', 7) })

    const result = await resolveSiteAsset('/logo.svg', getBlogSettingsBundleSync(), getTestRuntime())
    expect(result).not.toBeNull()
    expect(result!.content.length).toBeGreaterThan(0)
    expect(result!.etag).not.toBe('etag-broken')
  })

  it('falls back to default when assets section is missing', async () => {
    setBlogSettingsBundleForTests({ ...TEST_BLOG_SETTINGS_BUNDLE, assets: null })

    const result = await resolveSiteAsset('/logo.svg', getBlogSettingsBundleSync(), getTestRuntime())
    expect(result).not.toBeNull()
    expect(result!.content.length).toBeGreaterThan(0)
  })

  it('serves a second read of the same ref from the in-process buffer cache', async () => {
    seedBranding({ faviconSvg: ref('etag-cached', 'image/svg+xml', 42) })
    seedObject('branding/favicon.svg', Buffer.from('<svg>cached</svg>', 'utf8'), 'image/svg+xml')

    const first = await fetchBrandingObject('faviconSvg', ref('etag-cached', 'image/svg+xml', 42), getTestRuntime())
    expect(first?.toString('utf8')).toBe('<svg>cached</svg>')
    mem.store.clear()
    const second = await fetchBrandingObject('faviconSvg', ref('etag-cached', 'image/svg+xml', 42), getTestRuntime())
    expect(second?.toString('utf8')).toBe('<svg>cached</svg>')
  })

  it('returns null for /robots.txt (handled by the route, not resolveSiteAsset)', async () => {
    const result = await resolveSiteAsset('/robots.txt', getBlogSettingsBundleSync(), getTestRuntime())
    expect(result).toBeNull()
  })
})
