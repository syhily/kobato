import type { AvatarSource } from '@kobato/api/floor/assets/avatar'

import { GRAVATAR_MIRROR_URLS } from '@kobato/api/floor/assets/gravatar'
import { encodedEmail } from '@kobato/api/floor/auth/security'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { user } from '@kobato/db/sqlite/schema/user'
import {
  DEFAULT_AVATAR_SIZE_BUCKET,
  defaultAvatarPath,
  defaultAvatarUrl,
  fetchAvatarByChain,
  fetchAvatarImage,
  fetchGithubAvatarDataUrl,
  fetchGithubAvatarImage,
  fetchQQAvatarImage,
  getQQAvatarUrl,
  isQQEmail,
  probeAvatarMirrors,
  resolveAvatarForEmail,
  resolveAvatarSize,
  serveAvatar,
} from '@kobato/server/domains/engagement/comments/avatar'
import { type AvatarEntry, AVATAR_STATUS, get, set } from '@kobato/server/infra/cache/registry'
import { imageWidth } from '@kobato/server/infra/image/compress'
import { __clearLogCaptureForTests, __logCaptureForTests } from '@kobato/server/infra/logger'
import { __setDnsLookupForTests } from '@kobato/server/infra/safe-fetch'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { Buffer } from 'node:buffer'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import z from 'zod'

const zodSchema1 = z.object({ status: z.union([z.literal(0), z.literal(1)]), buffer: z.instanceof(Buffer).nullable() })
const zodSchema2 = verbatimStringSchema

const dnsSeam = async () => [{ address: '203.0.113.10', family: 4 }]
__setDnsLookupForTests(dnsSeam)

const db = getTestDb()

const GRAVATAR_HASH = 'abcdef0123456789'.repeat(4)

beforeEach(async () => {
  await clearAllTables(db)
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  __clearLogCaptureForTests()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function pngOfSize(width: number): Promise<Buffer> {
  return sharp({ create: { width, height: width, channels: 3, background: { r: 32, g: 128, b: 200 } } })
    .png()
    .toBuffer()
}

async function seedUser(opts: Partial<typeof user.$inferInsert> = {}): Promise<number> {
  const rows = await db
    .insert(user)
    .values({
      name: opts.name ?? 'Alice',
      email: opts.email ?? `alice-${Math.random().toString(36).slice(2)}@example.com`,
      password: 'hashed',
      ...opts,
    })
    .returning({ id: user.id })
  return rows[0]!.id
}

function withAvatarConfig<T>(
  overrides: { mirror?: string; sources?: [AvatarSource, ...AvatarSource[]]; githubToken?: string },
  fn: () => Promise<T>,
): Promise<T> {
  const comments = TEST_BLOG_SETTINGS_BUNDLE.comments!
  setBlogSettingsBundleForTests({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    comments: {
      comments: {
        ...comments.comments,
        avatar: {
          ...comments.comments.avatar,
          ...(overrides.mirror !== undefined ? { mirror: overrides.mirror } : {}),
          ...(overrides.sources !== undefined ? { sources: overrides.sources } : {}),
        },
        ...(overrides.githubToken !== undefined ? { githubToken: overrides.githubToken } : {}),
      },
    },
  })
  return fn()
}

function withAllowedMirror<T>(fn: () => Promise<T>): Promise<T> {
  return withAvatarConfig({ mirror: 'https://gravatar.com/avatar/' }, fn)
}

function withAvatarSources<T>(sources: [AvatarSource, ...AvatarSource[]], fn: () => Promise<T>): Promise<T> {
  return withAvatarConfig({ sources }, fn)
}

function withGithubToken<T>(githubToken: string, fn: () => Promise<T>): Promise<T> {
  return withAvatarConfig({ githubToken }, fn)
}

function githubSearchResponse(items: unknown[]): Response {
  return new Response(JSON.stringify({ total_count: items.length, items }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

function mockFetch(responses: Array<Response | (() => Response)>) {
  let i = 0
  const fn = vi.fn(async (_input: string | URL, _init?: RequestInit) => {
    const r = responses[i]
    i += 1
    return typeof r === 'function' ? r() : (r ?? new Response(null, { status: 404 }))
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

async function cachedAvatar(size: number, email: string): Promise<AvatarEntry | null> {
  return get('avatar', { size, email }, zodSchema1)
}

describe('domains/engagement/comments/services/avatar — resolveAvatarSize', () => {
  it("defaults to the default size's bucket when the parameter is absent, blank, or not a number", () => {
    expect(DEFAULT_AVATAR_SIZE_BUCKET).toBe(128)
    expect(resolveAvatarSize(undefined)).toBe(128)
    expect(resolveAvatarSize('')).toBe(128)
    expect(resolveAvatarSize('  ')).toBe(128)
    expect(resolveAvatarSize('abc')).toBe(128)
    expect(resolveAvatarSize('Infinity')).toBe(128)
  })

  it('rounds an in-range integer up to the nearest bucket', () => {
    expect(resolveAvatarSize('120')).toBe(128)
    expect(resolveAvatarSize('48')).toBe(64)
    expect(resolveAvatarSize('32')).toBe(32)
    expect(resolveAvatarSize('65')).toBe(128)
    expect(resolveAvatarSize('129')).toBe(256)
  })

  it('truncates floats, clamps to 16..512, then buckets — nothing above 256 survives', () => {
    expect(resolveAvatarSize('119.9')).toBe(128)
    expect(resolveAvatarSize('1')).toBe(32)
    expect(resolveAvatarSize('-5')).toBe(32)
    expect(resolveAvatarSize('257')).toBe(256)
    expect(resolveAvatarSize('10000')).toBe(256)
  })
})

describe('domains/engagement/comments/services/avatar — isQQEmail / getQQAvatarUrl', () => {
  it('detects QQ emails', () => {
    expect(isQQEmail('12345@qq.com')).toBe(true)
    expect(isQQEmail('12345@qq.COM')).toBe(true)
    expect(isQQEmail('a@b.com')).toBe(false)
    expect(isQQEmail('not-email')).toBe(false)
  })

  it('returns null for non-QQ emails', () => {
    expect(getQQAvatarUrl('a@b.com', 80)).toBeNull()
  })

  it('builds the QQ avatar URL from the numeric uin', () => {
    expect(getQQAvatarUrl('12345@qq.com', 80)).toContain('dst_uin=12345')
  })

  it('picks spec=4 for sizes up to 100 and spec=5 above', () => {
    expect(getQQAvatarUrl('12345@qq.com', 100)).toContain('spec=4')
    expect(getQQAvatarUrl('12345@qq.com', 80)).toContain('spec=4')
    expect(getQQAvatarUrl('12345@qq.com', 101)).toContain('spec=5')
    expect(getQQAvatarUrl('12345@qq.com', 512)).toContain('spec=5')
  })
})

describe('domains/engagement/comments/services/avatar — defaultAvatarUrl', () => {
  it('joins the site website with the default avatar path', () => {
    const url = defaultAvatarUrl(getBlogSettingsBundleSync())
    expect(url).toMatch(/images\/default-avatar\.png$/)
    expect(url.startsWith('http')).toBe(true)
  })

  it('derives from the same site-relative path the browser redirect uses', () => {
    expect(defaultAvatarUrl(getBlogSettingsBundleSync()).endsWith(defaultAvatarPath())).toBe(true)
    expect(defaultAvatarPath()).toMatch(/^\/images\/default-avatar\.png(\?|$)/)
  })
})

describe('domains/engagement/comments/services/avatar — fetchAvatarImage', () => {
  it('returns null when the mirror is not on the SSRF allowlist', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const comments = TEST_BLOG_SETTINGS_BUNDLE.comments!
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      comments: {
        comments: {
          ...comments.comments,
          avatar: { ...comments.comments.avatar, mirror: 'https://evil.example/avatar' },
        },
      },
    })
    expect(await fetchAvatarImage('abc', 120, getBlogSettingsBundleSync())).toBeNull()
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(__logCaptureForTests()).toContainEqual(
      expect.objectContaining({ level: 'warn', msg: 'avatar mirror url rejected by ssrf guard' }),
    )
  })

  it('returns the compressed bytes on a 2xx response', async () => {
    const body = await pngOfSize(512)
    mockFetch([new Response(new Uint8Array(body), { status: 200, headers: { 'Content-Type': 'image/png' } })])
    const result = await withAllowedMirror(() => fetchAvatarImage('hash', 120, getBlogSettingsBundleSync()))
    expect(result).not.toBeNull()
    expect(await imageWidth(result!)).toBe(512)
  })

  it('returns null when the mirror redirects to the default avatar URL', async () => {
    const defaultUrl = defaultAvatarUrl(getBlogSettingsBundleSync())
    mockFetch([new Response(null, { status: 302, headers: { location: defaultUrl } })])
    expect(await withAllowedMirror(() => fetchAvatarImage('hash', 120, getBlogSettingsBundleSync()))).toBeNull()
  })

  it('returns null when the upstream image is narrower than the requested size (inline placeholder)', async () => {
    const body = await pngOfSize(24)
    mockFetch([new Response(new Uint8Array(body), { status: 200, headers: { 'Content-Type': 'image/png' } })])
    expect(await withAllowedMirror(() => fetchAvatarImage('hash', 120, getBlogSettingsBundleSync()))).toBeNull()
  })

  it('rejects an upstream body above the 2 MiB cap without buffering it', async () => {
    const body = await pngOfSize(512)
    const fetchFn = mockFetch([
      new Response(new Uint8Array(body), {
        status: 200,
        headers: { 'Content-Type': 'image/png', 'Content-Length': String(3 * 1024 * 1024) },
      }),
    ])

    expect(await withAllowedMirror(() => fetchAvatarImage('hash', 120, getBlogSettingsBundleSync()))).toBeNull()
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('accepts an upstream image at exactly the requested size', async () => {
    const body = await pngOfSize(120)
    mockFetch([new Response(new Uint8Array(body), { status: 200, headers: { 'Content-Type': 'image/png' } })])
    expect(await withAllowedMirror(() => fetchAvatarImage('hash', 120, getBlogSettingsBundleSync()))).not.toBeNull()
  })

  it('returns null when the upstream body is not a decodable image', async () => {
    const body = Buffer.from('<html>not an image</html>')
    mockFetch([new Response(new Uint8Array(body), { status: 200 })])
    expect(await withAllowedMirror(() => fetchAvatarImage('hash', 120, getBlogSettingsBundleSync()))).toBeNull()
  })

  it('follows a non-default redirect', async () => {
    const body = await pngOfSize(512)
    mockFetch([
      new Response(null, { status: 302, headers: { location: 'https://gravatar.com/avatar/real?d=x' } }),
      new Response(new Uint8Array(body), { status: 200 }),
    ])
    expect(await withAllowedMirror(() => fetchAvatarImage('hash', 120, getBlogSettingsBundleSync()))).not.toBeNull()
  })

  it('rejects a redirect to an internal address (SSRF)', async () => {
    const fetchFn = mockFetch([
      new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } }),
    ])
    expect(await withAllowedMirror(() => fetchAvatarImage('hash', 120, getBlogSettingsBundleSync()))).toBeNull()
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('returns null on a 4xx response', async () => {
    mockFetch([new Response(null, { status: 404 })])
    expect(await withAllowedMirror(() => fetchAvatarImage('hash', 120, getBlogSettingsBundleSync()))).toBeNull()
  })

  it('returns null when a 3xx response has no location header', async () => {
    mockFetch([new Response(null, { status: 302 })])
    expect(await withAllowedMirror(() => fetchAvatarImage('hash', 120, getBlogSettingsBundleSync()))).toBeNull()
  })

  it('returns null when fetch throws a network error', async () => {
    mockFetch([
      () => {
        throw new TypeError('fetch failed', { cause: new AggregateError([], 'ETIMEDOUT') })
      },
    ])
    expect(await withAllowedMirror(() => fetchAvatarImage('hash', 120, getBlogSettingsBundleSync()))).toBeNull()
    expect(__logCaptureForTests()).toContainEqual(
      expect.objectContaining({ level: 'warn', msg: 'avatar fetch failed', ctx: { error: 'fetch failed' } }),
    )
  })
})

describe('domains/engagement/comments/services/avatar — fetchQQAvatarImage', () => {
  it('returns null for non-QQ emails without calling fetch', async () => {
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    expect(await fetchQQAvatarImage('a@b.com', 120)).toBeNull()
    expect(spy).not.toHaveBeenCalled()
  })

  it('returns bytes on a 2xx response', async () => {
    const body = await pngOfSize(100)
    mockFetch([new Response(new Uint8Array(body), { status: 200 })])
    expect(await fetchQQAvatarImage('12345@qq.com', 120)).not.toBeNull()
  })

  it('returns null on a non-2xx response', async () => {
    mockFetch([new Response(null, { status: 500 })])
    expect(await fetchQQAvatarImage('12345@qq.com', 120)).toBeNull()
  })

  it('returns null when fetch throws a network error', async () => {
    mockFetch([
      () => {
        throw new TypeError('fetch failed', { cause: new AggregateError([], 'ETIMEDOUT') })
      },
    ])
    expect(await fetchQQAvatarImage('12345@qq.com', 120)).toBeNull()
    expect(__logCaptureForTests()).toContainEqual(
      expect.objectContaining({ level: 'warn', msg: 'avatar fetch failed', ctx: { error: 'fetch failed' } }),
    )
  })

  it('rejects a redirect response instead of following it', async () => {
    const fetchFn = mockFetch([
      new Response(null, { status: 302, headers: { location: 'https://evil.example/avatar.png' } }),
    ])
    expect(await fetchQQAvatarImage('12345@qq.com', 120)).toBeNull()
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })
})

describe('domains/engagement/comments/services/avatar — fetchGithubAvatarImage', () => {
  it('returns null without calling fetch when no GitHub token is configured', async () => {
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    expect(await fetchGithubAvatarImage('someone@example.com', 120, getBlogSettingsBundleSync())).toBeNull()
    expect(spy).not.toHaveBeenCalled()
  })

  it('resolves the email via the Search API and fetches the CDN image by numeric id', async () => {
    const body = await pngOfSize(128)
    const fetchFn = mockFetch([
      githubSearchResponse([{ id: 1761698 }]),
      new Response(new Uint8Array(body), { status: 200 }),
    ])

    const result = await withGithubToken('ghp_test', () =>
      fetchGithubAvatarImage('Someone@Example.com', 120, getBlogSettingsBundleSync()),
    )

    expect(result).not.toBeNull()
    expect(fetchFn).toHaveBeenCalledTimes(2)
    const [searchUrl, searchInit] = fetchFn.mock.calls[0]!
    expect(String(searchUrl)).toBe('https://api.github.com/search/users?q=someone%40example.com+in:email')
    expect(searchInit?.headers).toMatchObject({ Authorization: 'Bearer ghp_test' })
    expect(String(fetchFn.mock.calls[1]![0])).toBe('https://avatars.githubusercontent.com/u/1761698?s=120')
  })

  it('returns null on a 403/429 rate-limit response without fetching the image', async () => {
    const fetchFn = mockFetch([new Response(null, { status: 403 })])
    expect(
      await withGithubToken('ghp_test', () =>
        fetchGithubAvatarImage('someone@example.com', 120, getBlogSettingsBundleSync()),
      ),
    ).toBeNull()
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('returns null when the search finds no user', async () => {
    const fetchFn = mockFetch([githubSearchResponse([])])
    expect(
      await withGithubToken('ghp_test', () =>
        fetchGithubAvatarImage('someone@example.com', 120, getBlogSettingsBundleSync()),
      ),
    ).toBeNull()
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('returns null on a malformed search payload and on a non-numeric id', async () => {
    mockFetch([new Response('not json', { status: 200 })])
    expect(
      await withGithubToken('ghp_test', () =>
        fetchGithubAvatarImage('someone@example.com', 120, getBlogSettingsBundleSync()),
      ),
    ).toBeNull()

    mockFetch([githubSearchResponse([{ id: 'not-a-number' }])])
    expect(
      await withGithubToken('ghp_test', () =>
        fetchGithubAvatarImage('someone@example.com', 120, getBlogSettingsBundleSync()),
      ),
    ).toBeNull()
  })

  it('returns null when the CDN image fetch fails after a successful lookup', async () => {
    const fetchFn = mockFetch([githubSearchResponse([{ id: 1761698 }]), new Response(null, { status: 404 })])
    expect(
      await withGithubToken('ghp_test', () =>
        fetchGithubAvatarImage('someone@example.com', 120, getBlogSettingsBundleSync()),
      ),
    ).toBeNull()
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })
})

describe('domains/engagement/comments/services/avatar — fetchAvatarByChain', () => {
  it('follows the configured order — gravatar before qq short-circuits the qq fetch', async () => {
    const body = await pngOfSize(512)
    const fetchFn = mockFetch([new Response(new Uint8Array(body), { status: 200 })])

    const result = await withAvatarConfig({ mirror: 'https://gravatar.com/avatar/', sources: ['gravatar', 'qq'] }, () =>
      fetchAvatarByChain({ email: '12345@qq.com', hash: GRAVATAR_HASH }, 120, getBlogSettingsBundleSync()),
    )

    expect(result).not.toBeNull()
    expect(fetchFn).toHaveBeenCalledTimes(1)
    expect(String(fetchFn.mock.calls[0]![0])).toContain('https://gravatar.com/avatar/')
  })

  it('skips email-keyed sources when the email is unknown (hash-only requests)', async () => {
    const body = await pngOfSize(512)
    const fetchFn = mockFetch([new Response(new Uint8Array(body), { status: 200 })])

    const result = await withAvatarConfig(
      { mirror: 'https://gravatar.com/avatar/', sources: ['qq', 'github', 'gravatar'], githubToken: 'ghp_test' },
      () => fetchAvatarByChain({ email: null, hash: GRAVATAR_HASH }, 120, getBlogSettingsBundleSync()),
    )

    expect(result).not.toBeNull()
    expect(fetchFn).toHaveBeenCalledTimes(1)
    expect(String(fetchFn.mock.calls[0]![0])).toContain('https://gravatar.com/avatar/')
  })

  it('returns null when every source in the chain misses', async () => {
    const fetchFn = mockFetch([new Response(null, { status: 404 })])

    const result = await withAvatarConfig({ mirror: 'https://gravatar.com/avatar/', sources: ['qq', 'gravatar'] }, () =>
      fetchAvatarByChain({ email: '12345@qq.com', hash: GRAVATAR_HASH }, 120, getBlogSettingsBundleSync()),
    )

    expect(result).toBeNull()
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('serves the github hit without reaching later sources', async () => {
    const body = await pngOfSize(128)
    const fetchFn = mockFetch([
      githubSearchResponse([{ id: 1761698 }]),
      new Response(new Uint8Array(body), { status: 200 }),
    ])

    const result = await withAvatarConfig({ githubToken: 'ghp_test', sources: ['github', 'gravatar'] }, () =>
      fetchAvatarByChain({ email: '12345@qq.com', hash: GRAVATAR_HASH }, 120, getBlogSettingsBundleSync()),
    )

    expect(result).not.toBeNull()
    expect(fetchFn).toHaveBeenCalledTimes(2)
    expect(String(fetchFn.mock.calls[0]![0])).toContain('api.github.com/search/users')
  })
})

describe('domains/engagement/comments/services/avatar — fetchGithubAvatarDataUrl', () => {
  it('inlines the upstream bytes as a base64 data URL with the upstream content type', async () => {
    mockFetch([
      new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer, {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      }),
    ])

    const dataUrl = await fetchGithubAvatarDataUrl()

    expect(dataUrl).toBe('data:image/png;base64,iVBORw==')
  })

  it('defaults the content type to image/png when the upstream omits the header', async () => {
    mockFetch([new Response(new Uint8Array([1, 2, 3]).buffer, { status: 200 })])

    expect(await fetchGithubAvatarDataUrl()).toMatch(/^data:image\/png;base64,/)
  })

  it('resolves to an empty string when the upstream is not ok', async () => {
    mockFetch([new Response('not found', { status: 404 })])

    expect(await fetchGithubAvatarDataUrl()).toBe('')
  })

  it('serves a repeat call from the cache without a second upstream fetch', async () => {
    const fetchFn = mockFetch([
      new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer, {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      }),
    ])

    const first = await fetchGithubAvatarDataUrl()
    await vi.waitFor(async () => {
      expect(await get('githubAvatar', {}, zodSchema2.trim())).toBe('data:image/png;base64,iVBORw==')
    })
    const second = await fetchGithubAvatarDataUrl()

    expect(first).toBe('data:image/png;base64,iVBORw==')
    expect(second).toBe(first)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('caches a failure briefly — a repeat call is served from the cache without refetching', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const start = new Date('2026-07-19T00:00:00Z')
    vi.setSystemTime(start)
    const fetchFn = mockFetch([new Response('not found', { status: 404 })])

    expect(await fetchGithubAvatarDataUrl()).toBe('')
    await vi.waitFor(async () => {
      expect(await get('githubAvatar', {}, zodSchema2.trim())).toBe('')
    })
    expect(await fetchGithubAvatarDataUrl()).toBe('')
    expect(fetchFn).toHaveBeenCalledTimes(1)

    vi.setSystemTime(new Date(start.getTime() + 4 * 60 * 1000))
    expect(await fetchGithubAvatarDataUrl()).toBe('')
    expect(fetchFn).toHaveBeenCalledTimes(1)

    vi.setSystemTime(new Date(start.getTime() + 6 * 60 * 1000))
    expect(await fetchGithubAvatarDataUrl()).toBe('')
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('caches a successful fetch on the full bucket TTL', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const start = new Date('2026-07-19T00:00:00Z')
    vi.setSystemTime(start)
    const png = () =>
      new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer, {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      })
    const fetchFn = mockFetch([png(), png()])

    expect(await fetchGithubAvatarDataUrl()).toBe('data:image/png;base64,iVBORw==')
    await vi.waitFor(async () => {
      expect(await get('githubAvatar', {}, zodSchema2.trim())).toBe('data:image/png;base64,iVBORw==')
    })

    vi.setSystemTime(new Date(start.getTime() + 6 * 60 * 1000))
    expect(await fetchGithubAvatarDataUrl()).toBe('data:image/png;base64,iVBORw==')
    expect(fetchFn).toHaveBeenCalledTimes(1)

    vi.setSystemTime(new Date(start.getTime() + 16 * 60 * 1000))
    expect(await fetchGithubAvatarDataUrl()).toBe('data:image/png;base64,iVBORw==')
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('resolves to an empty string when the advertised body exceeds the byte cap', async () => {
    mockFetch([
      new Response(new Uint8Array([1]).buffer, {
        status: 200,
        headers: { 'Content-Type': 'image/png', 'Content-Length': String(1024 * 1024) },
      }),
    ])

    expect(await fetchGithubAvatarDataUrl()).toBe('')
  })

  it('resolves to an empty string when the fetched body exceeds the byte cap', async () => {
    mockFetch([new Response(new Uint8Array(600 * 1024).buffer, { status: 200 })])

    expect(await fetchGithubAvatarDataUrl()).toBe('')
  })

  it('resolves to an empty string when the fetch rejects (timeout / network)', async () => {
    mockFetch([
      () => {
        throw new DOMException('The operation timed out.', 'TimeoutError')
      },
    ])

    expect(await fetchGithubAvatarDataUrl()).toBe('')
  })
})

describe('domains/engagement/comments/services/avatar — resolveAvatarForEmail', () => {
  it('resolves a non-QQ email to its hash without fetching or warming the cache', async () => {
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)

    const hash = await resolveAvatarForEmail('someone@example.com', getBlogSettingsBundleSync())

    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(spy).not.toHaveBeenCalled()
    expect(await cachedAvatar(DEFAULT_AVATAR_SIZE_BUCKET, hash)).toBeNull()
  })

  it('pre-warms a HAVE_AVATAR entry at the default size bucket when the QQ fetch succeeds', async () => {
    const body = await pngOfSize(100)
    mockFetch([new Response(new Uint8Array(body), { status: 200 })])

    const hash = await resolveAvatarForEmail('12345@qq.com', getBlogSettingsBundleSync())

    const entry = await cachedAvatar(DEFAULT_AVATAR_SIZE_BUCKET, hash)
    expect(entry?.status).toBe(AVATAR_STATUS.HAVE_AVATAR)
    expect(entry?.buffer).toBeInstanceOf(Buffer)
  })

  it('pre-warms the NO_AVATAR sentinel when the QQ upstream has no avatar', async () => {
    mockFetch([new Response(null, { status: 404 })])

    const hash = await resolveAvatarForEmail('12345@qq.com', getBlogSettingsBundleSync())

    expect(await cachedAvatar(DEFAULT_AVATAR_SIZE_BUCKET, hash)).toEqual({
      status: AVATAR_STATUS.NO_AVATAR,
      buffer: null,
    })
  })

  it('skips the QQ fetch and keeps the entry when a HAVE_AVATAR entry is already cached', async () => {
    const hash = await encodedEmail('12345@qq.com')
    await set(
      'avatar',
      { size: DEFAULT_AVATAR_SIZE_BUCKET, email: hash },
      { status: AVATAR_STATUS.HAVE_AVATAR, buffer: Buffer.from('cached-av') },
    )
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    expect(await resolveAvatarForEmail('12345@qq.com', getBlogSettingsBundleSync())).toBe(hash)

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(await cachedAvatar(DEFAULT_AVATAR_SIZE_BUCKET, hash)).toEqual({
      status: AVATAR_STATUS.HAVE_AVATAR,
      buffer: Buffer.from('cached-av'),
    })
  })

  it('never lets a transient upstream failure shadow a still-cached positive entry', async () => {
    const hash = await encodedEmail('12345@qq.com')
    await set(
      'avatar',
      { size: DEFAULT_AVATAR_SIZE_BUCKET, email: hash },
      { status: AVATAR_STATUS.HAVE_AVATAR, buffer: Buffer.from('cached-av') },
    )
    const fetchSpy = mockFetch([
      () => {
        throw new TypeError('fetch failed', { cause: new AggregateError([], 'ETIMEDOUT') })
      },
    ])

    await resolveAvatarForEmail('12345@qq.com', getBlogSettingsBundleSync())

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(await cachedAvatar(DEFAULT_AVATAR_SIZE_BUCKET, hash)).toEqual({
      status: AVATAR_STATUS.HAVE_AVATAR,
      buffer: Buffer.from('cached-av'),
    })
  })

  it('skips the QQ fetch when a NO_AVATAR entry is already cached', async () => {
    const hash = await encodedEmail('12345@qq.com')
    await set(
      'avatar',
      { size: DEFAULT_AVATAR_SIZE_BUCKET, email: hash },
      { status: AVATAR_STATUS.NO_AVATAR, buffer: null },
    )
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    expect(await resolveAvatarForEmail('12345@qq.com', getBlogSettingsBundleSync())).toBe(hash)

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(await cachedAvatar(DEFAULT_AVATAR_SIZE_BUCKET, hash)).toEqual({
      status: AVATAR_STATUS.NO_AVATAR,
      buffer: null,
    })
  })

  it('pre-warms via the chain for a plain email when a GitHub token is configured', async () => {
    const body = await pngOfSize(128)
    const fetchFn = mockFetch([
      githubSearchResponse([{ id: 1761698 }]),
      new Response(new Uint8Array(body), { status: 200 }),
    ])

    const hash = await withAvatarConfig({ githubToken: 'ghp_test', sources: ['github'] }, () =>
      resolveAvatarForEmail('someone@example.com', getBlogSettingsBundleSync()),
    )

    expect(fetchFn).toHaveBeenCalledTimes(2)
    const entry = await cachedAvatar(DEFAULT_AVATAR_SIZE_BUCKET, hash)
    expect(entry?.status).toBe(AVATAR_STATUS.HAVE_AVATAR)
    expect(entry?.buffer).toBeInstanceOf(Buffer)
  })
})

describe('domains/engagement/comments/services/avatar — serveAvatar', () => {
  it('redirects WITHOUT writing a negative entry when the hash resolves to no user', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    const result = await serveAvatar(db, '42', 120, getBlogSettingsBundleSync())

    expect(result).toEqual({ kind: 'redirect' })
    expect(await cachedAvatar(120, '42')).toBeNull()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('serves a QQ positive cache hit as png without fetching upstream (read-through)', async () => {
    const id = await seedUser({ email: '12345@qq.com' })
    const hash = await encodedEmail('12345@qq.com')
    await set('avatar', { size: 120, email: hash }, { status: AVATAR_STATUS.HAVE_AVATAR, buffer: Buffer.from('qq-av') })
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    const result = await serveAvatar(db, String(id), 120, getBlogSettingsBundleSync())

    expect(result).toEqual({ kind: 'png', buffer: Buffer.from('qq-av') })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('fetches a QQ avatar only once — a repeat request for the same identity is served from the cache', async () => {
    const id = await seedUser({ email: '12345@qq.com' })
    const fetchFn = mockFetch([new Response(new Uint8Array(await pngOfSize(100)), { status: 200 })])

    const first = await serveAvatar(db, String(id), 120, getBlogSettingsBundleSync())
    const second = await serveAvatar(db, String(id), 120, getBlogSettingsBundleSync())

    expect(first.kind).toBe('png')
    expect(second).toEqual(first)
    expect(fetchFn).toHaveBeenCalledTimes(1)
    const hash = await encodedEmail('12345@qq.com')
    const entry = await cachedAvatar(120, hash)
    expect(entry?.status).toBe(AVATAR_STATUS.HAVE_AVATAR)
  })

  it('redirects on a QQ negative-cache entry without fetching upstream', async () => {
    const id = await seedUser({ email: '12345@qq.com' })
    const hash = await encodedEmail('12345@qq.com')
    await set('avatar', { size: 120, email: hash }, { status: AVATAR_STATUS.NO_AVATAR, buffer: null })
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    const result = await serveAvatar(db, String(id), 120, getBlogSettingsBundleSync())

    expect(result).toEqual({ kind: 'redirect' })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('caches a QQ miss once — a repeat request redirects without a second upstream fetch', async () => {
    const id = await seedUser({ email: '12345@qq.com' })
    const fetchFn = mockFetch([new Response(null, { status: 404 })])

    const first = await withAvatarSources(['qq'], () => serveAvatar(db, String(id), 120, getBlogSettingsBundleSync()))
    const second = await serveAvatar(db, String(id), 120, getBlogSettingsBundleSync())

    expect(first).toEqual({ kind: 'redirect' })
    expect(second).toEqual({ kind: 'redirect' })
    expect(fetchFn).toHaveBeenCalledTimes(1)
    const hash = await encodedEmail('12345@qq.com')
    expect(await cachedAvatar(120, hash)).toEqual({ status: AVATAR_STATUS.NO_AVATAR, buffer: null })
  })

  it('writes a negative entry and redirects when a cold QQ fetch misses', async () => {
    const id = await seedUser({ email: '12345@qq.com' })
    mockFetch([new Response(null, { status: 404 })])

    const result = await serveAvatar(db, String(id), 120, getBlogSettingsBundleSync())

    expect(result).toEqual({ kind: 'redirect' })
    const hash = await encodedEmail('12345@qq.com')
    expect(await cachedAvatar(120, hash)).toEqual({ status: AVATAR_STATUS.NO_AVATAR, buffer: null })
  })

  it('serves a gravatar cache hit as png without fetching upstream', async () => {
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    await set(
      'avatar',
      { size: 120, email: GRAVATAR_HASH },
      { status: AVATAR_STATUS.HAVE_AVATAR, buffer: Buffer.from('av') },
    )

    const result = await serveAvatar(db, GRAVATAR_HASH, 120, getBlogSettingsBundleSync())

    expect(result).toEqual({ kind: 'png', buffer: Buffer.from('av') })
    expect(spy).not.toHaveBeenCalled()
  })

  it('redirects on a gravatar negative-cache entry without fetching upstream', async () => {
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    await set('avatar', { size: 120, email: GRAVATAR_HASH }, { status: AVATAR_STATUS.NO_AVATAR, buffer: null })

    const result = await serveAvatar(db, GRAVATAR_HASH, 120, getBlogSettingsBundleSync())

    expect(result).toEqual({ kind: 'redirect' })
    expect(spy).not.toHaveBeenCalled()
  })

  it('writes a negative entry and redirects when the gravatar fetch misses', async () => {
    mockFetch([new Response(null, { status: 404 })])

    const result = await withAllowedMirror(() => serveAvatar(db, GRAVATAR_HASH, 120, getBlogSettingsBundleSync()))

    expect(result).toEqual({ kind: 'redirect' })
    expect(await cachedAvatar(120, GRAVATAR_HASH)).toEqual({ status: AVATAR_STATUS.NO_AVATAR, buffer: null })
  })

  it('serves the fetched bytes and caches HAVE_AVATAR on a gravatar fetch hit', async () => {
    mockFetch([new Response(new Uint8Array(await pngOfSize(512)), { status: 200 })])

    const result = await withAllowedMirror(() => serveAvatar(db, GRAVATAR_HASH, 120, getBlogSettingsBundleSync()))

    expect(result.kind).toBe('png')
    if (result.kind === 'png') {
      const entry = await cachedAvatar(120, GRAVATAR_HASH)
      expect(entry?.status).toBe(AVATAR_STATUS.HAVE_AVATAR)
      expect(entry?.buffer?.equals(result.buffer)).toBe(true)
    }
  })

  it('persists a HAVE_AVATAR entry with a null buffer as NO_AVATAR and redirects without fetching', async () => {
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    await set('avatar', { size: 120, email: GRAVATAR_HASH }, { status: AVATAR_STATUS.HAVE_AVATAR, buffer: null })

    const result = await withAllowedMirror(() => serveAvatar(db, GRAVATAR_HASH, 120, getBlogSettingsBundleSync()))

    expect(result).toEqual({ kind: 'redirect' })
    expect(spy).not.toHaveBeenCalled()
  })

  it('rejects a non-hex hash without touching the cache or the mirror', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    const result = await serveAvatar(db, '../../etc/passwd', 120, getBlogSettingsBundleSync())

    expect(result).toEqual({ kind: 'redirect' })
    expect(await cachedAvatar(120, '../../etc/passwd')).toBeNull()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('still accepts a legacy 32-hex md5 hash and reaches the mirror branch', async () => {
    const md5 = 'd41d8cd98f00b204e9800998ecf8427e'
    mockFetch([new Response(null, { status: 404 })])

    const result = await withAllowedMirror(() => serveAvatar(db, md5, 120, getBlogSettingsBundleSync()))

    expect(result).toEqual({ kind: 'redirect' })
    expect(await cachedAvatar(120, md5)).toEqual({ status: AVATAR_STATUS.NO_AVATAR, buffer: null })
  })

  it('follows the configured source order — gravatar wins over qq for a QQ email', async () => {
    const id = await seedUser({ email: '12345@qq.com' })
    const fetchFn = mockFetch([new Response(new Uint8Array(await pngOfSize(512)), { status: 200 })])

    const result = await withAvatarConfig({ mirror: 'https://gravatar.com/avatar/', sources: ['gravatar', 'qq'] }, () =>
      serveAvatar(db, String(id), 120, getBlogSettingsBundleSync()),
    )

    expect(result.kind).toBe('png')
    expect(fetchFn).toHaveBeenCalledTimes(1)
    expect(String(fetchFn.mock.calls[0]![0])).toContain('https://gravatar.com/avatar/')
  })
})

describe('domains/engagement/comments/services/avatar — probeAvatarMirrors', () => {
  it('reports every preset, marking 2xx and 404 reachable and network failures unreachable', async () => {
    const fetchFn = vi.fn(async (input: string | URL) => {
      const url = String(input)
      if (url.startsWith('https://gravatar.loli.net/')) {
        return new Response(null, { status: 200 })
      }
      if (url.startsWith('https://gravatar.webp.se/')) {
        return new Response(null, { status: 404 })
      }
      throw new Error('connect ECONNREFUSED')
    })
    vi.stubGlobal('fetch', fetchFn)

    const results = await probeAvatarMirrors()

    expect(results.map((r) => r.url)).toEqual([...GRAVATAR_MIRROR_URLS])
    const byUrl = new Map(results.map((r) => [r.url, r]))
    expect(byUrl.get('https://gravatar.loli.net/avatar')).toMatchObject({ reachable: true })
    expect(byUrl.get('https://gravatar.webp.se/avatar')).toMatchObject({ reachable: true })
    expect(byUrl.get('https://gravatar.zeruns.com/avatar')).toMatchObject({ reachable: false })
    for (const result of results) {
      expect(result.latencyMs).toBeGreaterThanOrEqual(1)
    }
    expect(fetchFn).toHaveBeenCalledTimes(GRAVATAR_MIRROR_URLS.length)
    expect(String(fetchFn.mock.calls[0]![0])).toMatch(/\/d41d8cd98f00b204e9800998ecf8427e\?s=32&d=404$/)
  })
})
