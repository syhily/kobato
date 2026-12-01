import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { buildCspHeader } from '@kobato/api/floor/settings/csp'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { describe, expect, it } from 'vitest'

const NONCE = 'abcdef0123456789'

function bundleWith(overrides: { host?: string | null }): BlogSettingsBundle {
  return {
    ...TEST_BLOG_SETTINGS_BUNDLE,
    assets:
      overrides.host === null
        ? null
        : { ...TEST_BLOG_SETTINGS_BUNDLE.assets!, asset: { host: overrides.host ?? '', scheme: 'https' } },
  }
}

describe('buildCspHeader', () => {
  it('includes the nonce in script-src in production', () => {
    const csp = buildCspHeader({ bundle: bundleWith({ host: null }), nonce: NONCE, isDev: false })
    const scriptSrc = /script-src[^;]*/.exec(csp)?.[0]
    expect(scriptSrc).toBe(`script-src 'self' 'nonce-${NONCE}'`)
    expect(scriptSrc).not.toContain('unsafe-inline')
  })

  it('uses unsafe-inline in script-src in dev mode and drops the nonce', () => {
    const csp = buildCspHeader({ bundle: bundleWith({ host: null }), nonce: NONCE, isDev: true })
    const scriptSrc = /script-src[^;]*/.exec(csp)?.[0]
    expect(scriptSrc).toBe("script-src 'self' 'unsafe-inline'")
    expect(csp).not.toContain(`nonce-${NONCE}`)
  })

  it('adds blob: to worker-src only in dev mode', () => {
    const devCsp = buildCspHeader({ bundle: null, nonce: NONCE, isDev: true })
    const devWorkerSrc = /worker-src[^;]*/.exec(devCsp)?.[0]
    expect(devWorkerSrc).toBe("worker-src 'self' blob:")

    const prodCsp = buildCspHeader({ bundle: null, nonce: NONCE, isDev: false })
    const prodWorkerSrc = /worker-src[^;]*/.exec(prodCsp)?.[0]
    expect(prodWorkerSrc).toBe("worker-src 'self'")
  })

  it('does NOT inject any per-font origin (self-hosted fonts are served from self / asset host)', () => {
    const csp = buildCspHeader({ bundle: bundleWith({ host: null }), nonce: NONCE, isDev: false })
    expect(csp).not.toContain('fonts.googleapis.com')
    expect(csp).not.toContain('fonts.bunny.net')
    expect(csp).not.toMatch(/font-src[^;]*https:/)
  })

  it('adds the asset host as an https origin', () => {
    const csp = buildCspHeader({ bundle: bundleWith({ host: 'cdn.example.com' }), nonce: NONCE, isDev: false })
    expect(csp).toContain('https://cdn.example.com')
    expect(csp).toContain("style-src 'self' 'unsafe-inline'  https://cdn.example.com")
    expect(csp).toContain("font-src 'self'  https://cdn.example.com")
    expect(csp).toContain("img-src 'self' data: blob:  https://cdn.example.com https://example.com")
    expect(csp).toContain("media-src 'self'  https://cdn.example.com https://example.com")
  })

  it('honors an http asset scheme instead of forcing https', () => {
    const bundle = bundleWith({ host: 'cdn.example.com' })
    bundle.assets!.asset.scheme = 'http'
    const csp = buildCspHeader({ bundle, nonce: NONCE, isDev: false })
    expect(csp).toContain('http://cdn.example.com')
    expect(csp).not.toContain('https://cdn.example.com')
  })

  it('allows any https image/media source in dev only (prod-shaped database copies carry baked absolute URLs)', () => {
    const devCsp = buildCspHeader({ bundle: null, nonce: NONCE, isDev: true })
    expect(devCsp).toContain("img-src 'self' data: blob:  https:")
    expect(devCsp).toContain("media-src 'self'  https:")

    const prodCsp = buildCspHeader({ bundle: null, nonce: NONCE, isDev: false })
    expect(prodCsp).not.toContain('https:')
  })

  it('adds the configured website origin (first-party absolute asset URLs survive off-origin serving)', () => {
    const csp = buildCspHeader({ bundle: bundleWith({ host: null }), nonce: NONCE, isDev: false })
    expect(csp).toContain("img-src 'self' data: blob:  https://example.com")
    expect(csp).toContain("media-src 'self'  https://example.com")
    expect(csp).toContain("connect-src 'self'")
  })

  it('never widens connect-src: browser RUM relays through the same-origin intake', () => {
    for (const isDev of [true, false]) {
      const csp = buildCspHeader({ bundle: null, nonce: NONCE, isDev })
      expect(csp).toContain("connect-src 'self'")
      expect(csp).not.toContain('rum/v1')
      expect(csp).not.toContain('openobserve')
    }

    const devScriptSrc = /script-src[^;]*/.exec(buildCspHeader({ bundle: null, nonce: NONCE, isDev: true }))?.[0]
    expect(devScriptSrc).toBe("script-src 'self' 'unsafe-inline'")

    const prodScriptSrc = /script-src[^;]*/.exec(buildCspHeader({ bundle: null, nonce: NONCE, isDev: false }))?.[0]
    expect(prodScriptSrc).toBe(`script-src 'self' 'nonce-${NONCE}'`)
  })

  it('handles a null bundle without throwing', () => {
    const csp = buildCspHeader({ bundle: null, nonce: NONCE, isDev: false })
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("connect-src 'self'")
    expect(csp).not.toMatch(/https:\/\/[^']/)
  })

  it('always sets the restrictive baseline directives (object-src, frame-ancestors, form-action, base-uri)', () => {
    for (const isDev of [true, false]) {
      const csp = buildCspHeader({ bundle: null, nonce: NONCE, isDev })
      expect(csp).toContain("object-src 'none'")
      expect(csp).toContain("frame-ancestors 'none'")
      expect(csp).toContain("form-action 'self'")
      expect(csp).toContain("base-uri 'self'")
      expect(csp).not.toContain('upgrade-insecure-requests')
    }
  })

  it('emits upgrade-insecure-requests only for an https-configured website', () => {
    const httpsBundle = bundleWith({ host: null })
    expect(httpsBundle.siteIdentity?.website).toMatch(/^https:/)
    expect(buildCspHeader({ bundle: httpsBundle, nonce: NONCE, isDev: false })).toContain('upgrade-insecure-requests')

    const httpBundle = bundleWith({ host: null })
    httpBundle.siteIdentity = { ...httpBundle.siteIdentity!, website: 'http://localhost:4321' }
    expect(buildCspHeader({ bundle: httpBundle, nonce: NONCE, isDev: false })).not.toContain(
      'upgrade-insecure-requests',
    )
    expect(buildCspHeader({ bundle: httpBundle, nonce: NONCE, isDev: true })).not.toContain('upgrade-insecure-requests')
  })

  it('never adds an origin beyond the asset host and the configured website', () => {
    const csp = buildCspHeader({ bundle: bundleWith({ host: 'cdn.example.com' }), nonce: NONCE, isDev: false })
    const origins = csp.match(/https?:\/\/[^;\s]+/g) ?? []
    expect([...new Set(origins)].sort()).toEqual(['https://cdn.example.com', 'https://example.com'].sort())
    expect(csp).toContain("connect-src 'self'")
  })
})
