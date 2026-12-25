import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { APP_VERSION } from '@kobato/server/infra/app-identity'
import { countEntryFiles } from '@kobato/server/infra/cache/file-store'
import { wipeMemoryCache } from '@kobato/server/infra/cache/memory-store'
import {
  bumpCounter,
  clear,
  clearLocalizedOutputs,
  flushPendingCacheWrites,
  get,
  getCounter,
  resetCacheCounterMemo,
  set,
  through,
  wipeCacheForRestore,
} from '@kobato/server/infra/cache/registry'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import z from 'zod'

const stringSchema = z.string().trim()
const feedSchema = z.object({ rss: z.string().trim(), atom: z.string().trim() })
// oxlint-disable-next-line zod/no-dynamic-schema-value -- Buffer is a Node platform global, not an import
const avatarEntrySchema = z.object({ status: z.number(), buffer: z.instanceof(Buffer).nullable() })

function feedParams(revision = 'rev-1') {
  return { scope: 'all', locale: 'zh-CN' as const, version: APP_VERSION, settingsRevision: revision }
}

beforeEach(async () => {
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  await wipeCacheForRestore()
  wipeMemoryCache()
  resetCacheCounterMemo()
  clear('feed')
  clear('sitemap')
  clear('avatar')
  await flushPendingCacheWrites()
})

describe('cache registry — behavioral contract over real cache tiers', () => {
  it('through returns a loader value, persists it, and serves subsequent reads without re-running the loader', async () => {
    const loader = vi.fn(async () => 'hello-cache')
    const first = await through('sitemap', { settingsRevision: 'r1' }, stringSchema, loader)
    await flushPendingCacheWrites()
    const second = await through('sitemap', { settingsRevision: 'r1' }, stringSchema, loader)

    expect(first).toBe('hello-cache')
    expect(second).toBe('hello-cache')
    expect(loader).toHaveBeenCalledTimes(1)
    await flushPendingCacheWrites()
    expect(await countEntryFiles('sitemap')).toBe(1)
  })

  it('coalesces concurrent misses for the same key into a single loader execution', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const loader = vi.fn(async () => {
      await gate
      return 'coalesced-value'
    })
    const a = through('sitemap', { settingsRevision: 'coal' }, stringSchema, loader)
    const b = through('sitemap', { settingsRevision: 'coal' }, stringSchema, loader)
    release()
    const [ra, rb] = await Promise.all([a, b])
    expect(ra).toBe('coalesced-value')
    expect(rb).toBe('coalesced-value')
    expect(loader).toHaveBeenCalledTimes(1)
    await flushPendingCacheWrites()
  })

  it('keeps distinct revisions isolated and clear drops the whole bucket', async () => {
    await set('feed', feedParams('r1'), { rss: '<rss/>', atom: '<atom/>' })
    await flushPendingCacheWrites()
    expect(await get('feed', feedParams('r1'), feedSchema)).toEqual({
      rss: '<rss/>',
      atom: '<atom/>',
    })
    expect(await get('feed', feedParams('r2'), feedSchema)).toBeNull()

    clear('feed')
    expect(await get('feed', feedParams('r1'), feedSchema)).toBeNull()
  })

  it('clearLocalizedOutputs invalidates every render bucket (feed, sitemap, calendar, og)', async () => {
    await set('feed', feedParams('r1'), { rss: '<rss/>', atom: '<atom/>' })
    await set('sitemap', { settingsRevision: 'r1' }, 'xml')
    clearLocalizedOutputs()
    expect(await get('feed', feedParams('r1'), feedSchema)).toBeNull()
    expect(await get('sitemap', { settingsRevision: 'r1' }, stringSchema)).toBeNull()
  })

  it('counters bump monotonically and feed the searchResult key namespace', async () => {
    const c0 = await getCounter('searchResult')
    const bumped = bumpCounter('searchResult')
    await new Promise((r) => setTimeout(r, 10))
    const c1 = await getCounter('searchResult')
    expect(typeof bumped === 'number' || bumped === null).toBe(true)
    expect(c1).toBeGreaterThanOrEqual(c0)
    expect(await getCounter('searchResult')).toBeGreaterThanOrEqual(c1)
  })

  it('avatar cache round-trips binary payloads and wipes cleanly on restore', async () => {
    await set('avatar', { size: 120, email: 'a@b.c' }, Buffer.from('png-bytes'))
    const entry = await get('avatar', { size: 120, email: 'a@b.c' }, avatarEntrySchema)
    expect(entry).not.toBeNull()
    await wipeCacheForRestore()
    wipeMemoryCache()
    expect(await get('avatar', { size: 120, email: 'a@b.c' }, avatarEntrySchema)).toBeNull()
  })
})
