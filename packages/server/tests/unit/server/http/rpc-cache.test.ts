import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { representationRevisionsFor } from '@kobato/server/floor/settings/representation-scopes'
import { CONTENT_CACHE_TAG, DETAIL_READ_CACHE, LISTING_READ_CACHE, rpcReadCache } from '@kobato/server/http/rpc-cache'
import { resetRpcCacheStore, rpcCacheStore } from '@kobato/server/infra/cache/rpc-store'
import { makeAuthedCtx, makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import z from 'zod'

const zodSchema1 = z.object({ value: z.number() })

beforeEach(() => {
  resetRpcCacheStore()
})

describe('rpcReadCache', () => {
  it('serves an anonymous repeat read from the store', async () => {
    const context = makePublicCtx()
    const loader = vi.fn(async () => ({ value: 1 }))

    const first = await rpcReadCache(context, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)
    const second = await rpcReadCache(context, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)

    expect(loader).toHaveBeenCalledTimes(1)
    expect(second).toEqual(first)
  })

  it('bypasses the store for a signed-in viewer', async () => {
    const context = makeAuthedCtx()
    const loader = vi.fn(async () => ({ value: 1 }))

    await rpcReadCache(context, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)
    await rpcReadCache(context, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)

    expect(loader).toHaveBeenCalledTimes(2)
  })

  it('keys entries by locale', async () => {
    const zh = makePublicCtx({ localization: { locale: 'zh-CN', timeZone: 'Asia/Shanghai' } })
    const en = makePublicCtx({ localization: { locale: 'en-US', timeZone: 'Asia/Shanghai' } })
    const loader = vi.fn(async () => ({ value: 1 }))

    await rpcReadCache(zh, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)
    await rpcReadCache(en, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)

    expect(loader).toHaveBeenCalledTimes(2)
  })

  it('keys listing reads by the listing representation revision', async () => {
    const revisions = representationRevisionsFor(TEST_BLOG_SETTINGS_BUNDLE)
    const base = makePublicCtx({
      localization: { locale: 'zh-CN', timeZone: 'Asia/Shanghai', revisions },
    })
    const changed = makePublicCtx({
      localization: { locale: 'zh-CN', timeZone: 'Asia/Shanghai', revisions: { ...revisions, listing: 'other' } },
    })
    const loader = vi.fn(async () => ({ value: 1 }))

    await rpcReadCache(base, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)
    await rpcReadCache(changed, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)

    expect(loader).toHaveBeenCalledTimes(2)
  })

  it('keeps detail reads on the detail representation revision', async () => {
    const revisions = representationRevisionsFor(TEST_BLOG_SETTINGS_BUNDLE)
    const base = makePublicCtx({
      localization: { locale: 'zh-CN', timeZone: 'Asia/Shanghai', revisions },
    })
    const listingChanged = makePublicCtx({
      localization: { locale: 'zh-CN', timeZone: 'Asia/Shanghai', revisions: { ...revisions, listing: 'other' } },
    })
    const detailChanged = makePublicCtx({
      localization: { locale: 'zh-CN', timeZone: 'Asia/Shanghai', revisions: { ...revisions, detail: 'other' } },
    })
    const loader = vi.fn(async () => ({ value: 1 }))

    await rpcReadCache(base, 'detail', ['k'], DETAIL_READ_CACHE, loader, zodSchema1)
    await rpcReadCache(listingChanged, 'detail', ['k'], DETAIL_READ_CACHE, loader, zodSchema1)
    expect(loader).toHaveBeenCalledTimes(1)

    await rpcReadCache(detailChanged, 'detail', ['k'], DETAIL_READ_CACHE, loader, zodSchema1)
    expect(loader).toHaveBeenCalledTimes(2)
  })

  it('keys entries by the caller key parts', async () => {
    const context = makePublicCtx()
    const loader = vi.fn(async () => ({ value: 1 }))

    await rpcReadCache(context, 'listing', ['a', 1], LISTING_READ_CACHE, loader, zodSchema1)
    await rpcReadCache(context, 'listing', ['a', 2], LISTING_READ_CACHE, loader, zodSchema1)

    expect(loader).toHaveBeenCalledTimes(2)
  })

  it('recomputes after the content tag is revalidated', async () => {
    const context = makePublicCtx()
    const loader = vi.fn(async () => ({ value: 1 }))

    await rpcReadCache(context, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)
    await rpcCacheStore().revalidate({ tags: [CONTENT_CACHE_TAG] })
    await rpcReadCache(context, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)

    expect(loader).toHaveBeenCalledTimes(2)
  })

  it('ignores a revalidation of an unrelated tag', async () => {
    const context = makePublicCtx()
    const loader = vi.fn(async () => ({ value: 1 }))

    await rpcReadCache(context, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)
    await rpcCacheStore().revalidate({ tags: ['unrelated'] })
    await rpcReadCache(context, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)

    expect(loader).toHaveBeenCalledTimes(1)
  })

  it('never caches a loader failure', async () => {
    const context = makePublicCtx()
    let calls = 0
    const loader = async () => {
      calls += 1
      if (calls === 1) {
        throw new Error('boom')
      }
      return { value: calls }
    }

    await expect(rpcReadCache(context, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)).rejects.toThrow(
      'boom',
    )
    const second = await rpcReadCache(context, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)

    expect(calls).toBe(2)
    expect(second).toEqual({ value: 2 })
  })
})
