import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { InfiniteOptionsOut } from '@orpc/tanstack-query'

import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { toastApiError } from '@kobato/sdk/document/toast-api-error'
import { useInfiniteScrollSentinel } from '@kobato/sdk/document/use-infinite-scroll-sentinel'
import { type InfiniteData, type QueryKey, useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef } from 'react'

export interface AdminListPageShape {
  hasMore: boolean
  total?: number
}

export interface AdminInfiniteListSource<TInput, TPage extends AdminListPageShape> {
  key(): QueryKey
  infiniteOptions(options: {
    input: (pageParam: number) => TInput
    initialPageParam: number
    getNextPageParam: (lastPage: TPage, allPages: TPage[], lastPageParam: number) => number | undefined
    enabled?: boolean
    refetchInterval?: number
  }): InfiniteOptionsOut<TPage, Error, InfiniteData<TPage, number>, number, undefined>
}

export function useAdminInfiniteList<TInput, TPage extends AdminListPageShape, TRow>({
  namespace,
  pageSize,
  buildInput,
  selectRows,
  noun,
  enabled = true,
  refetchInterval,
}: {
  namespace: AdminInfiniteListSource<TInput, TPage>
  pageSize: number
  buildInput: (offset: number) => TInput
  selectRows: (page: TPage) => TRow[]
  noun?: UiMessageId
  enabled?: boolean
  refetchInterval?: number
}) {
  const { t } = useI18n()
  const options = namespace.infiniteOptions({
    input: buildInput,
    initialPageParam: 0,
    getNextPageParam: (lastPage, _allPages, lastPageParam) => (lastPage.hasMore ? lastPageParam + pageSize : undefined),
    enabled,
    refetchInterval,
  })
  const listQuery = useInfiniteQuery(options)
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = listQuery

  const pages = listQuery.data?.pages ?? []
  const rows = pages.flatMap((page) => selectRows(page))
  const firstPage = pages[0]
  const total = firstPage?.total ?? 0

  useEffect(() => {
    if (noun && listQuery.error) {
      toastApiError(listQuery.error, 'admin.toast.listLoadFailed', t, { noun: t(noun) })
    }
  }, [listQuery.error, noun, t])

  const sentinelRef = useInfiniteScrollSentinel({
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    tailKey: rows.length,
  })

  const queryClient = useQueryClient()
  const queryKeyRef = useRef(options.queryKey)
  useEffect(() => {
    queryKeyRef.current = options.queryKey
  }, [options.queryKey])
  const patchPages = useCallback(
    (patch: (data: InfiniteData<TPage, number>) => InfiniteData<TPage, number>) => {
      queryClient.setQueryData<InfiniteData<TPage, number>>(queryKeyRef.current, (old) => (old ? patch(old) : old))
    },
    [queryClient],
  )
  const reset = useCallback(() => {
    void queryClient.resetQueries({ queryKey: namespace.key() })
  }, [queryClient, namespace])
  const invalidate = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: namespace.key() })
  }, [queryClient, namespace])

  return {
    rows,
    total,
    pages,
    firstPage,
    isLoading: listQuery.isLoading,
    isFetching: listQuery.isFetching,
    error: listQuery.error,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    sentinelRef,
    patchPages,
    reset,
    invalidate,
  }
}
