import { createLibraryBrowser, type LibraryBrowser, type LibraryScheduler } from '../services/library-browser'
import { useDisposableStore } from './useDisposableStore'

interface UseLibraryBrowserOptions<TItem> {
  search: (query: string) => Promise<TItem[] | undefined>
  scheduler?: LibraryScheduler
  debounceMs?: number
}

export function useLibraryBrowser<TItem>({
  search,
  scheduler,
  debounceMs,
}: UseLibraryBrowserOptions<TItem>): LibraryBrowser<TItem> {
  return useDisposableStore(
    () => createLibraryBrowser<TItem>({ search, scheduler, debounceMs }),
    [search, scheduler, debounceMs],
  )
}
