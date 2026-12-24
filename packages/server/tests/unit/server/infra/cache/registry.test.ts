import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { Buffer } from 'node:buffer'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import z from 'zod'

const fileStoreMock = vi.hoisted(() => ({
  getItemWithExpiry: vi.fn<(bucket: string, key: string) => Promise<{ value: unknown; expiresAtMs: number } | null>>(),
  getItemRawWithExpiry:
    vi.fn<(bucket: string, key: string) => Promise<{ value: Buffer; expiresAtMs: number } | null>>(),
  removeItem: vi.fn<(bucket: string, key: string) => Promise<void>>(),
  setItem: vi.fn<(bucket: string, key: string, value: unknown, opts: unknown) => Promise<string>>(),
  setItemRaw: vi.fn<(bucket: string, key: string, value: Buffer, opts: unknown) => Promise<void>>(),
  readGeneration: vi.fn<(bucket: string) => Promise<number>>(),
  bumpGeneration: vi.fn<(bucket: string) => number>(),
  unlinkBucketEntriesSync: vi.fn<(bucket: string) => number>(),
  trashBucketSync: vi.fn<(bucket: string) => void>(),
  wipeCache: vi.fn<() => Promise<void>>(),
}))

vi.mock('@kobato/server/infra/cache/file-store', () => fileStoreMock)

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { representationRevisionsFor } from '@kobato/server/floor/settings/representation-scopes'
import { APP_VERSION } from '@kobato/server/infra/app-identity'
import { __resetMemoryCacheForTests } from '@kobato/server/infra/cache/memory-store'
import {
  __flushCacheWritesForTests,
  __resetCacheCountersForTests,
  AVATAR_STATUS,
  bumpCounter,
  clear,
  clearLocalizedOutputs,
  get,
  getCounter,
  set,
  through,
  wipeCacheForRestore,
} from '@kobato/server/infra/cache/registry'
import { rpcCacheStore } from '@kobato/server/infra/cache/rpc-store'

const foundFlagSchema = z.object({ found: z.boolean() })
const metaFieldSchema = z.object({ meta: z.number() })
const jsonMirrorSchema = z.looseObject({
  count: z.number().nullable(),
  at: z.string().trim(),
  nested: z.record(z.string(), z.json()),
})
const stringArraySchema = z.array(z.string().trim())

const zodSchema1 = z.object({ rss: z.string().trim(), atom: z.string().trim() })
const zodSchema2 = z.union([z.string().trim(), stringArraySchema, z.record(z.string(), z.json())])
const zodSchema3 = z.instanceof(Buffer)
const zodSchema4 = stringArraySchema
const zodSchema5 = z.object({ status: z.union([z.literal(0), z.literal(1)]), buffer: z.instanceof(Buffer).nullable() })
const zodSchema6 = verbatimStringSchema

const REVISIONS = representationRevisionsFor(TEST_BLOG_SETTINGS_BUNDLE)

const originalProd = import.meta.env.PROD

beforeEach(() => {
  vi.clearAllMocks()
  unsafeCast<{ PROD: boolean }>(import.meta.env).PROD = true
  __resetCacheCountersForTests()
  __resetMemoryCacheForTests()
  fileStoreMock.getItemWithExpiry.mockResolvedValue(null)
  fileStoreMock.getItemRawWithExpiry.mockResolvedValue(null)
  fileStoreMock.removeItem.mockResolvedValue(undefined)
  fileStoreMock.setItem.mockImplementation(async (_bucket, _key, value) => JSON.stringify(value))
  fileStoreMock.setItemRaw.mockResolvedValue(undefined)
  fileStoreMock.readGeneration.mockResolvedValue(0)
  fileStoreMock.bumpGeneration.mockReturnValue(1)
  fileStoreMock.unlinkBucketEntriesSync.mockReturnValue(0)
  fileStoreMock.trashBucketSync.mockReturnValue(undefined)
  fileStoreMock.wipeCache.mockResolvedValue(undefined)
})

afterAll(() => {
  unsafeCast<{ PROD: boolean }>(import.meta.env).PROD = originalProd
})

afterEach(() => {
  vi.restoreAllMocks()
})

function mockNow(iso: string): number {
  const now = Date.parse(iso)
  vi.spyOn(Date, 'now').mockReturnValue(now)
  return now
}

describe('cache registry — through', () => {
  it('returns the cached value on a hit without running the loader', async () => {
    fileStoreMock.getItemWithExpiry.mockResolvedValue({ value: { rss: '<rss/>', atom: '<atom/>' }, expiresAtMs: 0 })
    const loader = vi.fn(async () => ({ rss: '<rss/>', atom: '<atom/>' }))
    const onHit = vi.fn()

    const value = await through(
      'feed',
      { scope: 'all', locale: 'zh-CN', version: APP_VERSION, settingsRevision: REVISIONS.feed },
      zodSchema1,
      loader,
      { onHit },
    )

    expect(value).toEqual({ rss: '<rss/>', atom: '<atom/>' })
    expect(fileStoreMock.getItemWithExpiry).toHaveBeenCalledWith(
      'feed',
      `feed:xml:zh-CN:${APP_VERSION}:${REVISIONS.feed}:all`,
    )
    expect(loader).not.toHaveBeenCalled()
    expect(onHit).toHaveBeenCalledWith({ rss: '<rss/>', atom: '<atom/>' })
    expect(fileStoreMock.setItem).not.toHaveBeenCalled()
  })

  it('runs the loader on a miss and writes the result back', async () => {
    const now = mockNow('2026-01-01T00:00:00.000Z')
    const loader = vi.fn().mockResolvedValue(['a', 'b'])

    const value = await through('sitemap', { settingsRevision: 'rev' }, zodSchema2, loader)

    expect(value).toEqual(['a', 'b'])
    expect(loader).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => {
      expect(fileStoreMock.setItem).toHaveBeenCalledWith('sitemap', 'sitemap:xmlrev', ['a', 'b'], {
        expiresAtMs: now + 300_000,
      })
    })
  })

  it('coalesces concurrent misses for the same key into one loader run', async () => {
    let release!: (value: string[]) => void
    const loader = vi.fn(
      () =>
        new Promise<string[]>((resolve) => {
          release = resolve
        }),
    )

    const first = through('sitemap', { settingsRevision: 'rev' }, zodSchema2, loader)
    const second = through('sitemap', { settingsRevision: 'rev' }, zodSchema2, loader)
    await vi.waitFor(() => {
      expect(loader).toHaveBeenCalledTimes(1)
    })
    release(['x'])

    await expect(first).resolves.toEqual(['x'])
    await expect(second).resolves.toEqual(['x'])
    expect(loader).toHaveBeenCalledTimes(1)
  })

  it('degrades to a plain load when the read fails', async () => {
    const now = mockNow('2026-01-01T00:00:00.000Z')
    fileStoreMock.getItemWithExpiry.mockRejectedValue(new Error('disk down'))
    const loader = vi.fn().mockResolvedValue('<xml/>')

    const value = await through('sitemap', { settingsRevision: 'sitemap-rev' }, zodSchema2, loader)

    expect(value).toBe('<xml/>')
    expect(loader).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => {
      expect(fileStoreMock.setItem).toHaveBeenCalledWith('sitemap', 'sitemap:xmlsitemap-rev', '<xml/>', {
        expiresAtMs: now + 300_000,
      })
    })
  })

  it('returns the loader value before a slow write settles (fire-and-forget)', async () => {
    let releaseWrite!: (text: string) => void
    fileStoreMock.setItem.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          releaseWrite = resolve
        }),
    )
    const loader = vi.fn().mockResolvedValue(['c1'])

    await expect(through('sitemap', { settingsRevision: 'rev' }, zodSchema2, loader)).resolves.toEqual(['c1'])
    expect(fileStoreMock.setItem).toHaveBeenCalledTimes(1)
    releaseWrite('["c1"]')
  })

  it('tracks a fire-and-forget write so a cold-cache reset can wait for it', async () => {
    const rendered = Buffer.from('calendar-png')
    let releaseWrite!: () => void
    let persisted: Buffer | null = null
    fileStoreMock.setItemRaw.mockImplementation(async () => {
      await new Promise<void>((resolve) => {
        releaseWrite = resolve
      })
      persisted = rendered
    })
    fileStoreMock.getItemRawWithExpiry.mockImplementation(async () =>
      persisted === null ? null : { value: persisted, expiresAtMs: Date.now() + 60_000 },
    )
    const loader = vi.fn().mockResolvedValue(rendered)
    const params = {
      date: '2026-06-17',
      theme: 'light',
      locale: 'zh-CN',
      version: 'v1',
      settingsRevision: 'rev',
    } as const

    await expect(through('calendar', params, zodSchema3, loader)).resolves.toBe(rendered)

    let flushed = false
    const flushing = __flushCacheWritesForTests().then(() => {
      flushed = true
    })
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(flushed).toBe(false)

    releaseWrite()
    await expect(flushing).resolves.toBeUndefined()
    await expect(__flushCacheWritesForTests()).resolves.toBeUndefined()

    await expect(through('calendar', params, zodSchema3, loader)).resolves.toBe(rendered)
    expect(loader).toHaveBeenCalledTimes(1)
  })

  it('still returns the loader value when the write fails, without an unhandled rejection', async () => {
    fileStoreMock.setItem.mockRejectedValue(new Error('disk down'))
    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown) => unhandled.push(reason)
    process.on('unhandledRejection', onUnhandled)
    try {
      const loader = vi.fn().mockResolvedValue(['c1'])
      const value = await through('sitemap', { settingsRevision: 'rev' }, zodSchema2, loader)
      expect(value).toEqual(['c1'])
      await new Promise((resolve) => setImmediate(resolve))
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
    expect(unhandled).toEqual([])
  })

  it('swallows ttlFor and codec failures without rejecting the lookup', async () => {
    fileStoreMock.setItemRaw.mockImplementation(() => {
      throw new Error('codec exploded')
    })
    const loader = vi.fn().mockResolvedValue(Buffer.from('png'))

    await expect(
      through(
        'og',
        { slug: 'post-x', title: 'T', summary: 'S', cover: '', settingsRevision: REVISIONS.og },
        zodSchema3,
        loader,
      ),
    ).resolves.toEqual(Buffer.from('png'))
  })

  it('skips the write when cacheWhen rejects the loader value', async () => {
    const loader = vi.fn().mockResolvedValue([])

    const value = await through('searchResult', { generation: 3, parts: ['like', 'foo'] }, zodSchema4, loader)

    expect(value).toEqual([])
    expect(fileStoreMock.setItem).not.toHaveBeenCalled()
  })
})

describe('cache registry — devBypass', () => {
  it('re-runs the loader in dev but still writes the entry', async () => {
    unsafeCast<{ PROD: boolean }>(import.meta.env).PROD = false
    fileStoreMock.getItemRawWithExpiry.mockResolvedValue({ value: Buffer.from('stale-png'), expiresAtMs: 0 })
    const loader = vi.fn().mockResolvedValue(Buffer.from('fresh-png'))

    const value = await through(
      'og',
      { slug: 'post-x', title: 'T', summary: 'S', cover: '', settingsRevision: REVISIONS.og },
      zodSchema3,
      loader,
    )

    expect(value).toEqual(Buffer.from('fresh-png'))
    expect(fileStoreMock.getItemRawWithExpiry).not.toHaveBeenCalled()
    expect(loader).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => {
      expect(fileStoreMock.setItemRaw).toHaveBeenCalledTimes(1)
    })
  })

  it('serves the cached entry in production', async () => {
    fileStoreMock.getItemRawWithExpiry.mockResolvedValue({ value: Buffer.from('cached-png'), expiresAtMs: 0 })
    const loader = vi.fn()

    const value = await through(
      'calendar',
      {
        date: '2026-06-17',
        theme: 'light',
        locale: 'zh-CN',
        version: APP_VERSION,
        settingsRevision: REVISIONS.calendar,
      },
      zodSchema3,
      loader,
    )

    expect(value).toEqual(Buffer.from('cached-png'))
    expect(loader).not.toHaveBeenCalled()
  })
})

describe('cache registry — key shapes', () => {
  it('folds the settings revision and the OG render inputs into the key', async () => {
    const params = {
      slug: 'post-x',
      title: 'T',
      summary: 'S',
      cover: 'C',
      settingsRevision: REVISIONS.og,
    }
    await set('og', params, Buffer.from('png'))

    const key = unsafeCast<string>(fileStoreMock.setItemRaw.mock.calls[0]?.[1])
    expect(key.startsWith(`og:${REVISIONS.og}:post-x-`)).toBe(true)
    expect(key.slice(`og:${REVISIONS.og}:post-x-`.length)).toMatch(/^[0-9a-f]{16}$/)

    await set('og', { ...params, title: 'T2' }, Buffer.from('png'))
    const otherKey = unsafeCast<string>(fileStoreMock.setItemRaw.mock.calls[1]?.[1])
    expect(otherKey).not.toBe(key)

    await set('og', { ...params, settingsRevision: 'other-boot:0000000001' }, Buffer.from('png'))
    const nextGeneration = unsafeCast<string>(fileStoreMock.setItemRaw.mock.calls[2]?.[1])
    expect(nextGeneration).not.toBe(key)
    expect(nextGeneration.startsWith('og:other-boot:0000000001:post-x-')).toBe(true)
  })

  it('suffixes the dark calendar variant', async () => {
    await set(
      'calendar',
      {
        date: '2026-06-17',
        theme: 'dark',
        locale: 'zh-CN',
        version: APP_VERSION,
        settingsRevision: REVISIONS.calendar,
      },
      Buffer.from('png'),
    )
    await set(
      'calendar',
      {
        date: '2026-06-17',
        theme: 'light',
        locale: 'zh-CN',
        version: APP_VERSION,
        settingsRevision: REVISIONS.calendar,
      },
      Buffer.from('png'),
    )

    expect(fileStoreMock.setItemRaw.mock.calls[0]?.[1]).toBe(
      `calendar:zh-CN:${APP_VERSION}:${REVISIONS.calendar}:2026-06-17-dark`,
    )
    expect(fileStoreMock.setItemRaw.mock.calls[1]?.[1]).toBe(
      `calendar:zh-CN:${APP_VERSION}:${REVISIONS.calendar}:2026-06-17`,
    )
  })

  it('carries the fetch size in the avatar key', async () => {
    await set('avatar', { size: 120, email: 'a@b.c' }, { status: AVATAR_STATUS.HAVE_AVATAR, buffer: Buffer.from('x') })

    expect(fileStoreMock.setItemRaw.mock.calls[0]?.[1]).toBe('avatar:120:a@b.c')
  })

  it('hashes the search key parts', async () => {
    await set('searchResult', { generation: 7, parts: ['foo'] }, ['a'])
    const searchKey = unsafeCast<string>(fileStoreMock.setItem.mock.calls[0]?.[1])
    expect(searchKey).toMatch(/^search-result:7:[0-9a-f]{64}$/)
  })
})

describe('cache registry — avatar sentinel codec', () => {
  it('encodes a present avatar as sentinel byte 0 + payload', async () => {
    await set('avatar', { size: 80, email: 'a@b.c' }, { status: AVATAR_STATUS.HAVE_AVATAR, buffer: Buffer.from('png') })

    const blob = unsafeCast<Buffer>(fileStoreMock.setItemRaw.mock.calls[0]?.[2])
    expect(blob[0]).toBe(AVATAR_STATUS.HAVE_AVATAR)
    expect(blob.subarray(1).toString()).toBe('png')
  })

  it('encodes a missing avatar as the lone sentinel byte 1', async () => {
    await set('avatar', { size: 80, email: 'a@b.c' }, { status: AVATAR_STATUS.NO_AVATAR, buffer: null })

    const blob = unsafeCast<Buffer>(fileStoreMock.setItemRaw.mock.calls[0]?.[2])
    expect(blob).toEqual(Buffer.from([AVATAR_STATUS.NO_AVATAR]))
  })

  it('treats a HAVE_AVATAR entry with a null buffer as the negative sentinel', async () => {
    await set('avatar', { size: 80, email: 'a@b.c' }, { status: AVATAR_STATUS.HAVE_AVATAR, buffer: null })

    const blob = unsafeCast<Buffer>(fileStoreMock.setItemRaw.mock.calls[0]?.[2])
    expect(blob).toEqual(Buffer.from([AVATAR_STATUS.NO_AVATAR]))
  })

  it('round-trips the NO_AVATAR sentinel through get', async () => {
    fileStoreMock.getItemRawWithExpiry.mockResolvedValueOnce({
      value: Buffer.from([AVATAR_STATUS.NO_AVATAR]),
      expiresAtMs: 0,
    })
    await expect(get('avatar', { size: 80, email: 'a@b.c' }, zodSchema5)).resolves.toEqual({
      status: AVATAR_STATUS.NO_AVATAR,
      buffer: null,
    })
  })

  it('round-trips the HAVE_AVATAR sentinel through get', async () => {
    fileStoreMock.getItemRawWithExpiry.mockResolvedValueOnce({
      value: Buffer.concat([Buffer.from([AVATAR_STATUS.HAVE_AVATAR]), Buffer.from('png')]),
      expiresAtMs: 0,
    })
    await expect(get('avatar', { size: 80, email: 'a@b.c' }, zodSchema5)).resolves.toEqual({
      status: AVATAR_STATUS.HAVE_AVATAR,
      buffer: Buffer.from('png'),
    })
  })

  it('reads an unknown sentinel byte as a miss', async () => {
    fileStoreMock.getItemRawWithExpiry.mockResolvedValueOnce({ value: Buffer.from([7, 1, 2, 3]), expiresAtMs: 0 })
    await expect(get('avatar', { size: 80, email: 'a@b.c' }, zodSchema5)).resolves.toBeNull()
  })
})

describe('cache registry — get / set / remove / clear', () => {
  it('coalesces concurrent reads of the same key', async () => {
    fileStoreMock.getItemWithExpiry.mockResolvedValue({ value: { found: false }, expiresAtMs: 0 })

    const [a, b] = await Promise.all([
      get('sitemap', { settingsRevision: 'rev' }, foundFlagSchema),
      get('sitemap', { settingsRevision: 'rev' }, foundFlagSchema),
    ])

    expect(a).toEqual({ found: false })
    expect(b).toEqual({ found: false })
    expect(fileStoreMock.getItemWithExpiry).toHaveBeenCalledTimes(1)
    expect(fileStoreMock.getItemWithExpiry).toHaveBeenCalledWith('sitemap', 'sitemap:xmlrev')
  })

  it('clear unlinks the bucket synchronously, not by prefix scan', () => {
    clear('feed')

    expect(fileStoreMock.unlinkBucketEntriesSync).toHaveBeenCalledTimes(1)
    expect(fileStoreMock.unlinkBucketEntriesSync).toHaveBeenCalledWith('feed')
  })

  it('clear swallows a filesystem failure (best-effort invalidation)', () => {
    fileStoreMock.unlinkBucketEntriesSync.mockImplementation(() => {
      throw new Error('disk gone')
    })

    expect(() => clear('feed')).not.toThrow()
  })

  it('clearLocalizedOutputs renames every settings-derived bucket and throws the first failure', () => {
    fileStoreMock.trashBucketSync.mockImplementation(() => {
      throw new Error('rename failed')
    })

    expect(() => clearLocalizedOutputs()).toThrow('rename failed')
    expect(fileStoreMock.trashBucketSync.mock.calls.map(([bucket]) => bucket)).toEqual([
      'feed',
      'calendar',
      'og',
      'sitemap',
    ])
  })
})

describe('cache registry — counters', () => {
  it('rejects buckets that declare no counter', () => {
    expect(() => getCounter('og')).toThrow("cache 'og' declares no counter")
    expect(() => bumpCounter('feed')).toThrow("cache 'feed' declares no counter")
  })

  it('memoizes the generation and refreshes it on bump', async () => {
    fileStoreMock.readGeneration.mockResolvedValue(7)
    fileStoreMock.bumpGeneration.mockReturnValue(8)

    await expect(getCounter('searchResult')).resolves.toBe(7)
    await expect(getCounter('searchResult')).resolves.toBe(7)
    expect(fileStoreMock.readGeneration).toHaveBeenCalledTimes(1)

    expect(bumpCounter('searchResult')).toBe(8)
    expect(fileStoreMock.bumpGeneration).toHaveBeenCalledWith('searchResult')
    await expect(getCounter('searchResult')).resolves.toBe(8)
    expect(fileStoreMock.readGeneration).toHaveBeenCalledTimes(1)
  })

  it('does not memoize a failed read as generation 0', async () => {
    fileStoreMock.readGeneration.mockRejectedValueOnce(new Error('disk down')).mockResolvedValueOnce(5)

    await expect(getCounter('searchResult')).resolves.toBe(0)
    await expect(getCounter('searchResult')).resolves.toBe(5)
    expect(fileStoreMock.readGeneration).toHaveBeenCalledTimes(2)
  })

  it('re-reads the counter after the test reset', async () => {
    fileStoreMock.readGeneration.mockResolvedValue(42)

    await expect(getCounter('searchResult')).resolves.toBe(42)
    __resetCacheCountersForTests()
    await expect(getCounter('searchResult')).resolves.toBe(42)
    expect(fileStoreMock.readGeneration).toHaveBeenCalledTimes(2)
  })

  it('swallows a bump failure and reports it as null (best-effort invalidation)', () => {
    fileStoreMock.bumpGeneration.mockImplementation(() => {
      throw new Error('rename failed')
    })

    expect(bumpCounter('searchResult')).toBeNull()
  })
})

describe('cache registry — L1 memory tier', () => {
  it('serves a disk hit from L1 on the next read', async () => {
    fileStoreMock.getItemWithExpiry.mockResolvedValue({ value: { meta: 1 }, expiresAtMs: 0 })

    await expect(get('sitemap', { settingsRevision: 'rev' }, metaFieldSchema)).resolves.toEqual({
      meta: 1,
    })
    await expect(get('sitemap', { settingsRevision: 'rev' }, metaFieldSchema)).resolves.toEqual({
      meta: 1,
    })

    expect(fileStoreMock.getItemWithExpiry).toHaveBeenCalledTimes(1)
  })

  it('backfills the decoded binary value', async () => {
    fileStoreMock.getItemRawWithExpiry.mockResolvedValue({
      value: Buffer.concat([Buffer.from([AVATAR_STATUS.HAVE_AVATAR]), Buffer.from('png')]),
      expiresAtMs: 0,
    })

    await expect(get('avatar', { size: 80, email: 'a@b.c' }, zodSchema5)).resolves.toEqual({
      status: AVATAR_STATUS.HAVE_AVATAR,
      buffer: Buffer.from('png'),
    })
    await get('avatar', { size: 80, email: 'a@b.c' }, zodSchema5)

    expect(fileStoreMock.getItemRawWithExpiry).toHaveBeenCalledTimes(1)
  })

  it('mirrors the decoded binary shape, not the raw write value', async () => {
    await set('avatar', { size: 80, email: 'a@b.c' }, { status: AVATAR_STATUS.HAVE_AVATAR, buffer: null })

    await expect(get('avatar', { size: 80, email: 'a@b.c' }, zodSchema5)).resolves.toEqual({
      status: AVATAR_STATUS.NO_AVATAR,
      buffer: null,
    })
    expect(fileStoreMock.getItemRawWithExpiry).not.toHaveBeenCalled()
  })

  it('mirrors the JSON round-trip a disk read would produce', async () => {
    await set(
      'sitemap',
      { settingsRevision: 'rev' },
      {
        count: Number.NaN,
        at: new Date('2026-01-01T00:00:00.000Z'),
        nested: { missing: undefined, kept: 1 },
      },
    )

    const cached = unsafeCast<{
      count: unknown
      at: unknown
      nested: Record<string, unknown>
    }>(await get('sitemap', { settingsRevision: 'rev' }, jsonMirrorSchema))

    expect(cached.count).toBeNull()
    expect(cached.at).toBe('2026-01-01T00:00:00.000Z')
    expect(cached.nested).toEqual({ kept: 1 })
    expect('missing' in cached.nested).toBe(false)
    expect(fileStoreMock.getItemWithExpiry).not.toHaveBeenCalled()
  })

  it('gives the disk envelope and L1 the same absolute deadline', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
      await set('sitemap', { settingsRevision: 'rev' }, ['cat'])
      const options = unsafeCast<{ expiresAtMs: number }>(fileStoreMock.setItem.mock.calls[0]?.[3])
      expect(options.expiresAtMs).toBe(Date.now() + 300_000)

      vi.setSystemTime(new Date(options.expiresAtMs))
      await expect(get('sitemap', { settingsRevision: 'rev' }, zodSchema6.trim())).resolves.toBeNull()
      expect(fileStoreMock.getItemWithExpiry).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('honours the envelope deadline when backfilling, not a fresh one', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
      fileStoreMock.getItemWithExpiry
        .mockResolvedValueOnce({ value: 'v', expiresAtMs: Date.now() + 1_000 })
        .mockResolvedValue(null)

      await expect(get('sitemap', { settingsRevision: 'rev' }, zodSchema6.trim())).resolves.toBe('v')
      vi.setSystemTime(new Date('2026-01-01T00:00:01.000Z'))
      await expect(get('sitemap', { settingsRevision: 'rev' }, zodSchema6.trim())).resolves.toBeNull()

      expect(fileStoreMock.getItemWithExpiry).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('mirrors a successful write so a later read never touches disk', async () => {
    await set('sitemap', { settingsRevision: 'rev' }, ['cat'])

    await expect(get('sitemap', { settingsRevision: 'rev' }, stringArraySchema)).resolves.toEqual(['cat'])
    expect(fileStoreMock.getItemWithExpiry).not.toHaveBeenCalled()
  })

  it('does not mirror a write whose disk leg failed', async () => {
    fileStoreMock.setItem.mockRejectedValue(new Error('disk down'))

    await set('sitemap', { settingsRevision: 'rev' }, ['cat'])

    await expect(get('sitemap', { settingsRevision: 'rev' }, zodSchema6.trim())).resolves.toBeNull()
    expect(fileStoreMock.getItemWithExpiry).toHaveBeenCalledTimes(1)
  })

  it('clear drops the bucket memory tier even when the unlink fails', async () => {
    await set('sitemap', { settingsRevision: 'rev' }, ['cat'])
    fileStoreMock.unlinkBucketEntriesSync.mockImplementation(() => {
      throw new Error('disk gone')
    })

    clear('sitemap')

    await expect(get('sitemap', { settingsRevision: 'rev' }, zodSchema6.trim())).resolves.toBeNull()
    expect(fileStoreMock.getItemWithExpiry).toHaveBeenCalledTimes(1)
  })

  it("clearLocalizedOutputs drops every render bucket's memory tier", async () => {
    const feed = { scope: 'all', locale: 'zh-CN' as const, version: APP_VERSION, settingsRevision: REVISIONS.feed }
    const calendar = {
      date: '2026-06-17',
      theme: 'light' as const,
      locale: 'zh-CN' as const,
      version: APP_VERSION,
      settingsRevision: REVISIONS.calendar,
    }
    const og = { slug: 'post-x', title: 'T', summary: 'S', cover: '', settingsRevision: REVISIONS.og }
    const sitemap = { settingsRevision: 'sitemap-rev' }
    await set('feed', feed, { rss: 'x' })
    await set('calendar', calendar, Buffer.from('png'))
    await set('og', og, Buffer.from('png'))
    await set('sitemap', sitemap, '<urlset/>')

    clearLocalizedOutputs()

    await expect(get('feed', feed, zodSchema1)).resolves.toBeNull()
    await expect(get('calendar', calendar, zodSchema3)).resolves.toBeNull()
    await expect(get('og', og, zodSchema3)).resolves.toBeNull()
    await expect(get('sitemap', sitemap, zodSchema6.trim())).resolves.toBeNull()
    expect(fileStoreMock.getItemWithExpiry).toHaveBeenCalledTimes(2)
    expect(fileStoreMock.getItemRawWithExpiry).toHaveBeenCalledTimes(2)
  })

  it('wipeCacheForRestore drops every memory entry', async () => {
    await set('sitemap', { settingsRevision: 'rev' }, ['cat'])
    const rpcLoader = vi.fn(async () => 'filled')
    await rpcCacheStore().getOrSet('rpc-restore-probe', rpcLoader, { tags: ['content'] })

    await wipeCacheForRestore()

    await expect(get('sitemap', { settingsRevision: 'rev' }, zodSchema6.trim())).resolves.toBeNull()
    expect(fileStoreMock.wipeCache).toHaveBeenCalledTimes(1)
    await rpcCacheStore().getOrSet('rpc-restore-probe', rpcLoader, { tags: ['content'] })
    expect(rpcLoader).toHaveBeenCalledTimes(2)
  })
})
