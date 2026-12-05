import { resetRpcCacheStore, rpcCacheStore } from '@kobato/server/infra/cache/rpc-store'
import { beforeEach, describe, expect, it, vi } from 'vitest'

beforeEach(() => {
  resetRpcCacheStore()
})

describe('rpcCacheStore', () => {
  it('serves a repeat getOrSet from memory', async () => {
    const loader = vi.fn(async () => ({ value: 1 }))

    const first = await rpcCacheStore().getOrSet('k', loader, { tags: ['content'] })
    const second = await rpcCacheStore().getOrSet('k', loader, { tags: ['content'] })

    expect(loader).toHaveBeenCalledTimes(1)
    expect(second.output).toEqual(first.output)
  })

  it('resetRpcCacheStore drops every entry', async () => {
    const loader = vi.fn(async () => ({ value: 1 }))

    await rpcCacheStore().getOrSet('k', loader, { tags: ['content'] })
    resetRpcCacheStore()
    await rpcCacheStore().getOrSet('k', loader, { tags: ['content'] })

    expect(loader).toHaveBeenCalledTimes(2)
  })
})
