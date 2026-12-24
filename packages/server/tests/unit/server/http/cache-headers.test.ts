import { PUBLIC_REVALIDATED_CACHE_CONTROL } from '@kobato/api/floor/utils/cache-control'
import { describe, expect, it } from 'vitest'

import { AVATAR_REPRESENTATION } from '../../../../src/http/controllers/public/avatar.controller'
import { OG_REPRESENTATION } from '../../../../src/http/controllers/public/image.controller'
import { SITEMAP_REPRESENTATION } from '../../../../src/http/controllers/public/sitemap.controller'

describe('contract: cache-control on derived assets', () => {
  it('og image answers keep a short revalidation window (URL is content-stable, not immutable)', () => {
    expect(OG_REPRESENTATION.cacheControl).toBe('public, max-age=3600')
  })

  it('sitemap.xml is revalidated, not max-age: a domain change must not be shadowed', () => {
    expect(SITEMAP_REPRESENTATION.cacheControl).toBe('public, no-cache')
    expect(SITEMAP_REPRESENTATION.contentType).toBe('application/xml; charset=utf-8')
  })

  it('avatar answers emit a cache-control header (not a cache-busting default)', () => {
    expect(AVATAR_REPRESENTATION.cacheControl).toBe('public, max-age=604800')
  })

  it('branding assets and the sayaka site files share one revalidating floor constant', () => {
    expect(PUBLIC_REVALIDATED_CACHE_CONTROL).toBe('public, max-age=3600, must-revalidate')
  })
})
