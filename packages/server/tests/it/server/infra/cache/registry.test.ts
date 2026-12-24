import type { AppLocale } from '@kobato/api/floor/i18n/locales'

import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { representationRevisionsFor } from '@kobato/server/floor/settings/representation-scopes'
import { getBlogSettingsBundleSync } from '@kobato/server/floor/settings/snapshot'
import { APP_VERSION } from '@kobato/server/infra/app-identity'
import {
  __resetCacheCountersForTests,
  bumpCounter,
  clear,
  clearLocalizedOutputs,
  get,
  getCounter,
  through,
} from '@kobato/server/infra/cache/registry'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { Buffer } from 'node:buffer'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import z from 'zod'

const zodSchema1 = z.object({ rss: z.string().trim(), atom: z.string().trim() })
const zodSchema2 = verbatimStringSchema
const zodSchema3 = z.instanceof(Buffer)

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  __resetCacheCountersForTests()
})

async function waitForEntry<T>(read: () => Promise<T | null>, expected: T): Promise<void> {
  await vi.waitFor(async () => {
    expect(await read()).toEqual(expected)
  })
}

function withChangedFeedSettings() {
  const content = TEST_BLOG_SETTINGS_BUNDLE.content!
  return {
    ...TEST_BLOG_SETTINGS_BUNDLE,
    content: { ...content, feed: { full: !content.feed.full, size: content.feed.size + 1 } },
  }
}

function withChangedSecuritySettings() {
  return {
    ...TEST_BLOG_SETTINGS_BUNDLE,
    security: {
      ...TEST_BLOG_SETTINGS_BUNDLE.security!,
      csrf: { ...TEST_BLOG_SETTINGS_BUNDLE.security!.csrf, enabled: false },
    },
  }
}

function feedParams(overrides: { scope?: string; locale?: AppLocale; settingsRevision?: string } = {}) {
  return {
    scope: overrides.scope ?? 'all',
    locale: overrides.locale ?? ('zh-CN' as const),
    version: APP_VERSION,
    settingsRevision: overrides.settingsRevision ?? representationRevisionsFor(getBlogSettingsBundleSync()).feed,
  }
}

describe('cache registry (integration)', () => {
  it('through round-trips a json entry: miss → loader, then hit', async () => {
    const loader = vi.fn().mockResolvedValue({ rss: '<rss/>', atom: '<atom/>' })
    const params = feedParams()

    const first = await through('feed', params, zodSchema1, loader)
    await waitForEntry(() => get('feed', params, zodSchema1), {
      rss: '<rss/>',
      atom: '<atom/>',
    })
    const second = await through('feed', params, zodSchema1, loader)

    expect(first).toEqual({ rss: '<rss/>', atom: '<atom/>' })
    expect(second).toEqual(first)
    expect(loader).toHaveBeenCalledTimes(1)
  })

  it('clear deletes only the targeted bucket', async () => {
    await through('feed', feedParams(), zodSchema1, async () => ({
      rss: 'feed-xml',
      atom: 'feed-xml',
    }))
    await through('sitemap', { settingsRevision: 'sitemap-rev' }, zodSchema2.trim(), async () => '<urlset/>')
    await waitForEntry(() => get('feed', feedParams(), zodSchema1), {
      rss: 'feed-xml',
      atom: 'feed-xml',
    })
    await waitForEntry(() => get('sitemap', { settingsRevision: 'sitemap-rev' }, zodSchema2.trim()), '<urlset/>')

    clear('feed')

    expect(await get('feed', feedParams(), zodSchema1)).toBeNull()
    expect(await get('sitemap', { settingsRevision: 'sitemap-rev' }, zodSchema2.trim())).toEqual('<urlset/>')
  })

  it('a feed-relevant settings write moves the key — the previous generation is unreachable', async () => {
    const before = feedParams()
    await through('feed', before, zodSchema1, async () => ({
      rss: '<old/>',
      atom: '<old/>',
    }))
    await waitForEntry(() => get('feed', before, zodSchema1), {
      rss: '<old/>',
      atom: '<old/>',
    })

    setBlogSettingsBundleForTests(withChangedFeedSettings())
    const after = feedParams()
    expect(after.settingsRevision).not.toBe(before.settingsRevision)

    expect(await get('feed', after, zodSchema1)).toBeNull()
    const loader = vi.fn().mockResolvedValue({ rss: '<new/>', atom: '<new/>' })
    expect(await through('feed', after, zodSchema1, loader)).toEqual({
      rss: '<new/>',
      atom: '<new/>',
    })
    expect(loader).toHaveBeenCalledTimes(1)

    expect(await get('feed', before, zodSchema1)).toEqual({
      rss: '<old/>',
      atom: '<old/>',
    })
  })

  it('an UNRELATED settings write keeps the key — no needless invalidation', async () => {
    const params = feedParams()
    const loader = vi.fn().mockResolvedValue({ rss: '<rss/>', atom: '<atom/>' })
    await through('feed', params, zodSchema1, loader)
    await waitForEntry(() => get('feed', params, zodSchema1), {
      rss: '<rss/>',
      atom: '<atom/>',
    })

    setBlogSettingsBundleForTests(withChangedSecuritySettings())
    expect(feedParams().settingsRevision).toBe(params.settingsRevision)

    const again = await through('feed', params, zodSchema1, loader)
    expect(again).toEqual({ rss: '<rss/>', atom: '<atom/>' })
    expect(loader).toHaveBeenCalledTimes(1)
  })

  it('an in-flight render started before a save writes only its old revision key', async () => {
    const before = feedParams()
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const pending = through('feed', before, zodSchema1, async () => {
      await gate
      return { rss: '<stale/>', atom: '<stale/>' }
    })

    setBlogSettingsBundleForTests(withChangedFeedSettings())
    const after = feedParams()
    const fresh = await through('feed', after, zodSchema1, async () => ({
      rss: '<fresh/>',
      atom: '<fresh/>',
    }))
    expect(fresh).toEqual({ rss: '<fresh/>', atom: '<fresh/>' })
    await waitForEntry(() => get('feed', after, zodSchema1), fresh)

    clearLocalizedOutputs()

    release()
    await pending
    await vi.waitFor(async () => {
      expect(await get('feed', before, zodSchema1)).toEqual({
        rss: '<stale/>',
        atom: '<stale/>',
      })
    })

    expect(await get('feed', after, zodSchema1)).toBeNull()

    const retry = vi.fn().mockResolvedValue({ rss: '<fresh-2/>', atom: '<fresh-2/>' })
    expect(await through('feed', after, zodSchema1, retry)).toEqual({
      rss: '<fresh-2/>',
      atom: '<fresh-2/>',
    })
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('clearLocalizedOutputs reclaims immediately, without waiting for in-flight loads', async () => {
    let release!: () => void
    let settled = false
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const pending = through('feed', feedParams(), zodSchema1, async () => {
      await gate
      settled = true
      return { rss: '<late/>', atom: '<late/>' }
    })

    clearLocalizedOutputs()
    expect(settled).toBe(false)

    release()
    await pending
    expect(settled).toBe(true)
  })

  it('counter starts at 0, bumps monotonically, and memoizes', async () => {
    expect(await getCounter('searchResult')).toBe(0)

    bumpCounter('searchResult')
    bumpCounter('searchResult')
    expect(await getCounter('searchResult')).toBe(2)
  })

  it('counter re-reads the file after the test reset', async () => {
    bumpCounter('searchResult')
    expect(await getCounter('searchResult')).toBe(1)

    const { writeFileSync } = await import('node:fs')
    const path = await import('node:path')
    const { resolveCacheRoot } = await import('@kobato/server/infra/cache/file-store')
    writeFileSync(path.join(resolveCacheRoot(), 'searchResult', '_generation'), '9')
    __resetCacheCountersForTests()

    expect(await getCounter('searchResult')).toBe(9)
  })

  it('devBypass re-runs the loader in dev but still writes the entry', async () => {
    const loader = vi.fn().mockResolvedValue(Buffer.from('png-1'))
    const params = {
      slug: 'post-x',
      title: 'T',
      summary: 'S',
      cover: '',
      settingsRevision: representationRevisionsFor(getBlogSettingsBundleSync()).og,
    }

    await through('og', params, zodSchema3, loader)
    await waitForEntry(() => get('og', params, zodSchema3), Buffer.from('png-1'))
    loader.mockResolvedValue(Buffer.from('png-2'))
    await through('og', params, zodSchema3, loader)

    expect(loader).toHaveBeenCalledTimes(2)
    await waitForEntry(() => get('og', params, zodSchema3), Buffer.from('png-2'))
  })
})
