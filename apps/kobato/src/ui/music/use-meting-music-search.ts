import type { MetingSearchHit, MetingSource, SearchMusicOutput } from '@kobato/api/contracts/admin/music'

import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo, useState } from 'react'

import { useAdminInfiniteList } from '@/ui/design/lib/use-admin-infinite-list'

export function dedupeSearchHits(pages: SearchMusicOutput[]): MetingSearchHit[] {
  const seen = new Set<string>()
  return pages
    .flatMap((page) => page.results)
    .filter((hit) => {
      const key = `${hit.source}:${hit.sourceId}`
      if (seen.has(key)) {
        return false
      }
      seen.add(key)
      return true
    })
}

export function useMetingMusicSearch({ limit }: { limit: number }) {
  const [submitted, setSubmitted] = useState<{ source: MetingSource; keyword: string } | null>(null)

  const { pages, hasNextPage, isFetching, isFetchingNextPage, fetchNextPage, error } = useAdminInfiniteList({
    namespace: orpcQuery.admin.music.search,
    pageSize: limit,
    buildInput: (offset) => ({ ...submitted, keyword: submitted?.keyword ?? '', limit, offset }),
    selectRows: (page) => page.results,
    enabled: submitted !== null,
  })

  const results = useMemo(() => dedupeSearchHits(pages), [pages])

  const search = useCallback(({ source, keyword }: { source: MetingSource; keyword: string }) => {
    const trimmed = keyword.trim()
    if (trimmed === '') {
      return
    }
    setSubmitted({ source, keyword: trimmed })
  }, [])

  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) {
      void fetchNextPage()
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  const queryClient = useQueryClient()
  const reset = useCallback(() => {
    setSubmitted(null)
    queryClient.removeQueries({ queryKey: orpcQuery.admin.music.search.key() })
  }, [queryClient])

  return {
    results,
    hasMore: hasNextPage ?? false,
    isSearching: isFetching && !isFetchingNextPage,
    isLoadingMore: isFetchingNextPage,
    error: error?.message ?? null,
    search,
    loadMore,
    reset,
  }
}
