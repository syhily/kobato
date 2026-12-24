import type { HandlerContext } from '@kobato/server/http/request-context'

import { LISTING_READ_CACHE, contentWrite, rpcReadCache } from '@kobato/server/http/rpc-cache'
import { resetRpcCacheStore, rpcCacheStore } from '@kobato/server/infra/cache/rpc-store'
import { makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { call, os } from '@orpc/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import z from 'zod'

const zodSchema1 = z.object({ value: z.number() })

beforeEach(() => {
  resetRpcCacheStore()
})

const base = os.$context<HandlerContext>()

const write = base.use(contentWrite).handler(async ({ context }) => ({ store: context['cache/store'] }))

const failingWrite = base.use(contentWrite).handler(async () => {
  throw new Error('boom')
})

describe('contentWrite', () => {
  it('injects the rpc cache store into the procedure context', async () => {
    const result = await call(write, undefined, { context: makePublicCtx() })

    expect(result.store).toBe(rpcCacheStore())
  })

  it('revalidates the content tag once the handler completes', async () => {
    const context = makePublicCtx()
    const loader = vi.fn(async () => ({ value: 1 }))

    await rpcReadCache(context, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)
    await call(write, undefined, { context })
    await rpcReadCache(context, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)

    expect(loader).toHaveBeenCalledTimes(2)
  })

  it('skips the revalidation and propagates the error when the handler throws', async () => {
    const context = makePublicCtx()
    const loader = vi.fn(async () => ({ value: 1 }))

    await rpcReadCache(context, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)
    await expect(call(failingWrite, undefined, { context })).rejects.toThrow('boom')
    await rpcReadCache(context, 'listing', ['k'], LISTING_READ_CACHE, loader, zodSchema1)

    expect(loader).toHaveBeenCalledTimes(1)
  })

  it('leaves an unrelated tag untouched', async () => {
    const context = makePublicCtx()
    const loader = vi.fn(async () => ({ value: 1 }))

    await rpcCacheStore().getOrSet('unrelated', loader, {
      tags: ['unrelated'],
      ttl: 60_000,
      swr: 0,
      waitUntil: () => undefined,
    })
    await call(write, undefined, { context })
    await rpcCacheStore().getOrSet('unrelated', loader, {
      tags: ['unrelated'],
      ttl: 60_000,
      swr: 0,
      waitUntil: () => undefined,
    })

    expect(loader).toHaveBeenCalledTimes(1)
  })
})
