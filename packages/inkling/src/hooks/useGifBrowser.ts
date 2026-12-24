import { useMemo } from 'react'

import type { GifProviderConfig } from '../services/gif'

import { createGifBrowser, type GifBrowser, type GifFetchPage, type GifScheduler } from '../services/gif-browser'
import { useDisposableStore } from './useDisposableStore'
interface UseGifBrowserOptions {
  config: GifProviderConfig
  fetchPage?: GifFetchPage
  scheduler?: GifScheduler
  debounceMs?: number
}

export function useGifBrowser({ config, fetchPage, scheduler, debounceMs }: UseGifBrowserOptions): GifBrowser {
  const { provider, apiUrl, apiKey, contentFilter } = config
  const memoConfig = useMemo(
    () => ({ provider, apiUrl, apiKey, contentFilter }),
    [provider, apiUrl, apiKey, contentFilter],
  )
  return useDisposableStore(
    () => createGifBrowser({ config: memoConfig, fetchPage, scheduler, debounceMs }),
    [memoConfig, fetchPage, scheduler, debounceMs],
  )
}
