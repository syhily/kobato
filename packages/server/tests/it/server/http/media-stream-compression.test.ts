import type { ServerType } from '@hono/node-server'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Env } from '@kobato/server/http/hono-env'

import { serve } from '@hono/node-server'
import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { upsertSetting } from '@kobato/db/sqlite/operations/system/setting'
import { user as userTable } from '@kobato/db/sqlite/schema/user'
import { configureMiddleware } from '@kobato/server/http/middleware-pipeline'
import { setStorageDirOverride } from '@kobato/server/infra/data-paths'
import { resetBlogSettingsForTests, setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { Hono } from 'hono'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()
function seedSettingsRows(targetDb: typeof db, bundle: BlogSettingsBundle): void {
  const record: Record<string, unknown> = Object.fromEntries(Object.entries(bundle))
  for (const [section, meta] of Object.entries(SECTION_REGISTRY)) {
    const value = record[section]
    if (isRecord(value)) {
      upsertSetting(targetDb, value, null, meta.scope)
    }
  }
}

const SVG_BODY = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8">${'<rect width="8" height="8" fill="#0366d6"/><rect width="7" height="7" x="0.5" y="0.5" fill="#f9826c"/>'.repeat(40)}</svg>`
const SVG_BYTES = new TextEncoder().encode(SVG_BODY)
const FONT_HASH = 'a'.repeat(64)
const FONT_BYTES = new Uint8Array(2048).map((_, index) => index & 0xff)

const root = mkdtempSync(join(tmpdir(), 'media-stream-compression-'))
setStorageDirOverride(root)

let server: ServerType
let origin: string

beforeAll(async () => {
  mkdirSync(join(root, 'branding'), { recursive: true })
  mkdirSync(join(root, 'fonts', FONT_HASH), { recursive: true })
  writeFileSync(join(root, 'branding', 'smoke.svg'), SVG_BODY)
  writeFileSync(join(root, 'fonts', FONT_HASH, 'regular.ttf'), FONT_BYTES)
  const app = new Hono<Env>()
  configureMiddleware(app)
  const port = await new Promise<number>((resolve) => {
    server = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1', overrideGlobalObjects: false }, (info) =>
      resolve(info.port),
    )
  })
  origin = `http://127.0.0.1:${port}`
})

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  setStorageDirOverride(null)
  rmSync(root, { recursive: true, force: true })
})

beforeEach(async () => {
  await clearAllTables(db)
  resetBlogSettingsForTests()
  await db.insert(userTable).values({
    name: 'Admin',
    email: 'admin@example.com',
    password: 'not-a-real-hash',
    role: 'admin',
  })
})

async function getResource(path: string, ifNoneMatch?: string): Promise<Response> {
  return fetch(`${origin}${path}`, {
    method: 'GET',
    headers: {
      'accept-encoding': 'gzip',
      ...(ifNoneMatch === undefined ? {} : { 'if-none-match': ifNoneMatch }),
    },
    signal: AbortSignal.timeout(10_000),
  })
}

describe('plain HTTP media answers over the real compressed perimeter', () => {
  it('serves a compressible >=1 KiB storage svg uncompressed with a strong etag and exact 304 revalidation', async () => {
    expect(SVG_BYTES.byteLength).toBeGreaterThanOrEqual(1024)
    const res = await getResource('/storage/branding/smoke.svg')

    expect(res.status).toBe(200)
    expect(res.headers.get('content-encoding')).toBeNull()
    expect(res.headers.get('content-type')).toBe('image/svg+xml')
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable, no-transform')
    const etag = res.headers.get('etag')
    expect(etag).toMatch(/^"\d+-\d+"$/)
    expect(res.headers.get('content-length')).toBe(String(SVG_BYTES.byteLength))
    const body = new Uint8Array(await res.arrayBuffer())
    expect(body.byteLength).toBe(SVG_BYTES.byteLength)
    expect(Buffer.compare(Buffer.from(body), Buffer.from(SVG_BYTES))).toBe(0)

    const conditional = await getResource('/storage/branding/smoke.svg', etag ?? '')
    expect(conditional.status).toBe(304)
    expect(conditional.headers.get('etag')).toBe(etag)
    expect(await conditional.text()).toBe('')
  })

  it('serves a compressible >=1 KiB embedded ttf uncompressed with a strong etag and exact 304 revalidation', async () => {
    expect(FONT_BYTES.byteLength).toBeGreaterThanOrEqual(1024)
    const path = `/fonts/embedded/${FONT_HASH}/regular.ttf`
    const res = await getResource(path)

    expect(res.status).toBe(200)
    expect(res.headers.get('content-encoding')).toBeNull()
    expect(res.headers.get('content-type')).toBe('font/ttf')
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable, no-transform')
    const etag = res.headers.get('etag')
    expect(etag).toMatch(/^"\d+-\d+"$/)
    expect(res.headers.get('content-length')).toBe(String(FONT_BYTES.byteLength))
    const body = new Uint8Array(await res.arrayBuffer())
    expect(body.byteLength).toBe(FONT_BYTES.byteLength)
    expect(Buffer.compare(Buffer.from(body), Buffer.from(FONT_BYTES))).toBe(0)

    const conditional = await getResource(path, etag ?? '')
    expect(conditional.status).toBe(304)
    expect(conditional.headers.get('etag')).toBe(etag)
    expect(await conditional.text()).toBe('')
  })
})

describe('concurrent plain-HTTP resource multiplexing', () => {
  it('pairs overlapping feed, atom, sitemap, branding, storage and range responses to their own bodies and headers', async () => {
    const localBundle = {
      ...TEST_BLOG_SETTINGS_BUNDLE,
      assets: {
        ...TEST_BLOG_SETTINGS_BUNDLE.assets!,
        storage: { ...TEST_BLOG_SETTINGS_BUNDLE.assets!.storage, enabled: false },
      },
    }
    setBlogSettingsBundleForTests(localBundle)
    seedSettingsRows(db, localBundle)
    const requests = [
      fetch(`${origin}/feed`),
      fetch(`${origin}/feed/atom`),
      fetch(`${origin}/sitemap.xml`),
      fetch(`${origin}/favicon.svg`),
      fetch(`${origin}/storage/branding/smoke.svg`),
      fetch(`${origin}/storage/branding/smoke.svg`, { headers: { range: 'bytes=0-19' } }),
      fetch(`${origin}/fonts/embedded/${FONT_HASH}/regular.ttf`, { headers: { range: 'bytes=100-109' } }),
    ] as const
    const [rss, atom, sitemap, favicon, fullSvg, rangedSvg, rangedFont] = await Promise.all(requests)
    expect(rss.status).toBe(200)
    expect(atom.status).toBe(200)
    expect(sitemap.status).toBe(200)
    expect(favicon.status).toBe(200)
    expect(rss.headers.get('content-type')).toContain('application/xml')
    expect(atom.headers.get('content-type')).toContain('atom+xml')
    expect(sitemap.headers.get('content-type')).toBe('application/xml; charset=utf-8')
    expect(favicon.headers.get('content-type')).toBe('image/svg+xml')
    expect(fullSvg.status).toBe(200)
    expect(rangedSvg.status).toBe(206)
    expect(rangedFont.status).toBe(206)
    expect(rangedSvg.headers.get('content-range')).toBe(`bytes 0-19/${SVG_BYTES.byteLength}`)
    expect(rangedFont.headers.get('content-range')).toBe(`bytes 100-109/${FONT_BYTES.byteLength}`)
    expect(await rss.text()).toContain('<rss')
    expect(await atom.text()).toContain('<feed')
    expect(await sitemap.text()).toContain('<urlset')
    const faviconText = await favicon.text()
    expect(faviconText.startsWith('<svg')).toBe(true)
    expect(await fullSvg.text()).toBe(SVG_BODY)
    expect(await rangedSvg.text()).toBe(SVG_BODY.slice(0, 20))
    const fontSlice = new Uint8Array(await rangedFont.arrayBuffer())
    expect(Array.from(fontSlice)).toEqual(Array.from(FONT_BYTES.subarray(100, 110)))
  })
})
