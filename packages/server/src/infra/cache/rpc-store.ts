import type { CacheStore } from '@orpc/experimental-cache'

import { MemoryCacheStore } from '@orpc/experimental-cache/memory'

import { getLogger } from '../logger'

const log = getLogger('cache.rpc')

let store: CacheStore = new MemoryCacheStore()

export function rpcCacheStore(): CacheStore {
  return store
}

export function rpcCacheWaitUntil(promise: Promise<unknown>): void {
  promise.catch((error: unknown) => {
    log.warn('rpc read cache background refresh failed', { error })
  })
}

export function resetRpcCacheStore(): void {
  store = new MemoryCacheStore()
}
