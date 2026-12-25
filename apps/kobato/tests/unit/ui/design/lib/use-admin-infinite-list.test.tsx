// @vitest-environment happy-dom

import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { ReactNode } from 'react'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { clearTestToasts, toastSnapshots } from '@tests/utils/toast-probe'
import { describe, expect, it, vi } from 'vitest'

import { type AdminInfiniteListSource, useAdminInfiniteList } from '@/ui/design/lib/use-admin-infinite-list'
interface TestRow {
  id: string
}

interface TestPage {
  rows: TestRow[]
  total: number
  hasMore: boolean
}

interface TestInput {
  offset: number
  limit: number
}

function makeNamespace<TPage extends { hasMore: boolean; total?: number }>(
  fetchPage: (input: TestInput) => Promise<TPage>,
) {
  const namespace = {
    key: () => ['test', 'admin-infinite-list'],
    infiniteOptions(options: {
      input: (pageParam: number) => TestInput
      initialPageParam: number
      getNextPageParam: (lastPage: TPage, allPages: TPage[], lastPageParam: number) => number | undefined
      enabled?: boolean
    }) {
      return {
        queryKey: ['test', 'admin-infinite-list'] as const,
        queryFn: ({ pageParam }: { pageParam: number }) => fetchPage(options.input(pageParam)),
        initialPageParam: options.initialPageParam,
        getNextPageParam: options.getNextPageParam,
        enabled: options.enabled,
      }
    },
  }
  return testFixture<AdminInfiniteListSource<TestInput, TPage>>(namespace)
}

function makeWrapper(locale: AppLocale = 'zh-CN') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return Object.assign(
    function Wrapper({ children }: { children: ReactNode }) {
      return <QueryClientProvider client={queryClient}>{wrapWithI18n(children, { locale })}</QueryClientProvider>
    },
    { queryClient },
  )
}

function makePager(total: number) {
  const fetched: TestInput[] = []
  const fetchPage = vi.fn((input: TestInput) => {
    fetched.push(input)
    const rows: TestRow[] = []
    for (let n = input.offset; n < Math.min(input.offset + input.limit, total); n += 1) {
      rows.push({ id: `r${n}` })
    }
    return Promise.resolve<TestPage>({ rows, total, hasMore: input.offset + input.limit < total })
  })
  return { fetched, fetchPage }
}

function renderList({
  pageSize,
  fetchPage,
  locale = 'zh-CN',
  noun = 'admin.list.noun.tags',
}: {
  pageSize: number
  fetchPage: (input: TestInput) => Promise<TestPage>
  locale?: AppLocale
  noun?: UiMessageId
}) {
  return renderHook(
    () =>
      useAdminInfiniteList({
        namespace: makeNamespace(fetchPage),
        pageSize,
        buildInput: (offset) => ({ offset, limit: pageSize }),
        selectRows: (page) => page.rows,
        noun,
      }),
    { wrapper: makeWrapper(locale) },
  )
}

function rowIds(result: { current: { rows: TestRow[] } }): string[] {
  return result.current.rows.map((row) => row.id)
}

describe('ui/admin/shared/useAdminInfiniteList', () => {
  it('advances the offset by pageSize across pages and flattens rows', async () => {
    const { fetched, fetchPage } = makePager(5)
    const { result } = renderList({ pageSize: 2, fetchPage })

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(rowIds(result)).toEqual(['r0', 'r1'])
    expect(result.current.total).toBe(5)
    expect(result.current.hasNextPage).toBe(true)

    await act(async () => {
      await result.current.fetchNextPage()
    })
    await waitFor(() => expect(rowIds(result)).toEqual(['r0', 'r1', 'r2', 'r3']))
    expect(result.current.hasNextPage).toBe(true)

    await act(async () => {
      await result.current.fetchNextPage()
    })
    await waitFor(() => expect(rowIds(result)).toEqual(['r0', 'r1', 'r2', 'r3', 'r4']))
    expect(fetched.map((input) => input.offset)).toEqual([0, 2, 4])
  })

  it('stops paging once the last page reports hasMore false', async () => {
    const { fetched, fetchPage } = makePager(5)
    const { result } = renderList({ pageSize: 2, fetchPage })

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    await act(async () => {
      await result.current.fetchNextPage()
    })
    await act(async () => {
      await result.current.fetchNextPage()
    })
    await waitFor(() => expect(result.current.hasNextPage).toBe(false))

    await act(async () => {
      await result.current.fetchNextPage()
    })
    expect(fetched).toHaveLength(3)
    expect(rowIds(result)).toHaveLength(5)
  })

  it('derives the next offset from a dynamic pageSize', async () => {
    const { fetched, fetchPage } = makePager(60)
    const { result } = renderList({ pageSize: 25, fetchPage })

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    await act(async () => {
      await result.current.fetchNextPage()
    })
    await act(async () => {
      await result.current.fetchNextPage()
    })
    await waitFor(() => expect(result.current.rows).toHaveLength(60))

    expect(fetched.map((input) => input.offset)).toEqual([0, 25, 50])
    expect(result.current.hasNextPage).toBe(false)
  })

  it('handles an empty first page', async () => {
    const { fetchPage } = makePager(0)
    const { result } = renderList({ pageSize: 10, fetchPage })

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.rows).toEqual([])
    expect(result.current.total).toBe(0)
    expect(result.current.hasNextPage).toBe(false)
  })

  it('holds the query idle while enabled is false', async () => {
    const { fetchPage } = makePager(3)
    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) =>
        useAdminInfiniteList({
          namespace: makeNamespace(fetchPage),
          pageSize: 2,
          buildInput: (offset) => ({ offset, limit: 2 }),
          selectRows: (page) => page.rows,
          noun: 'admin.list.noun.tags',
          enabled,
        }),
      { wrapper: makeWrapper(), initialProps: { enabled: false } },
    )

    expect(result.current.isLoading).toBe(false)
    expect(fetchPage).not.toHaveBeenCalled()

    rerender({ enabled: true })
    await waitFor(() => expect(rowIds(result)).toEqual(['r0', 'r1']))
  })

  it('derives a 0 total for pages without a count aggregate', async () => {
    const fetchPage = vi.fn((input: TestInput) =>
      Promise.resolve({ rows: [{ id: 'r0' }], hasMore: input.offset + input.limit < 1 }),
    )
    const { result } = renderHook(
      () =>
        useAdminInfiniteList({
          namespace: makeNamespace(fetchPage),
          pageSize: 2,
          buildInput: (offset) => ({ offset, limit: 2 }),
          selectRows: (page) => page.rows,
          noun: 'admin.list.noun.tags',
        }),
      { wrapper: makeWrapper() },
    )

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(rowIds(result)).toEqual(['r0'])
    expect(result.current.total).toBe(0)
  })

  it('patchPages rewrites the cached pages in place', async () => {
    const { fetchPage } = makePager(4)
    const { result } = renderList({ pageSize: 2, fetchPage })

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(rowIds(result)).toEqual(['r0', 'r1'])

    await act(async () => {
      result.current.patchPages((data) => ({
        ...data,
        pages: data.pages.map((page) => ({ ...page, rows: page.rows.filter((row) => row.id !== 'r0') })),
      }))
    })
    await waitFor(() => expect(rowIds(result)).toEqual(['r1']))
    expect(fetchPage).toHaveBeenCalledTimes(1)
  })

  it('reset drops every cached page set for the namespace', async () => {
    const wrapper = makeWrapper()
    const { fetchPage } = makePager(3)
    const { result } = renderHook(
      () =>
        useAdminInfiniteList({
          namespace: makeNamespace(fetchPage),
          pageSize: 2,
          buildInput: (offset) => ({ offset, limit: 2 }),
          selectRows: (page) => page.rows,
          noun: 'admin.list.noun.tags',
        }),
      { wrapper },
    )

    await waitFor(() => expect(rowIds(result)).toEqual(['r0', 'r1']))
    expect(wrapper.queryClient.getQueryData(['test', 'admin-infinite-list'])).toBeDefined()

    act(() => {
      result.current.reset()
    })
    expect(wrapper.queryClient.getQueryData(['test', 'admin-infinite-list'])).toBeUndefined()
  })

  it('reset refetches the mounted query and the list recovers from a failed first page', async () => {
    const fetchPage = vi.fn<(input: TestInput) => Promise<TestPage>>()
    fetchPage.mockRejectedValueOnce(new Error('网络中断'))
    fetchPage.mockResolvedValue({ rows: [{ id: 'r0' }], total: 1, hasMore: false })
    const { result } = renderList({ pageSize: 2, fetchPage })

    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.rows).toEqual([])
    expect(fetchPage).toHaveBeenCalledTimes(1)

    await act(async () => {
      result.current.reset()
    })
    await waitFor(() => expect(result.current.error).toBeNull())
    expect(fetchPage).toHaveBeenCalledTimes(2)
    expect(rowIds(result)).toEqual(['r0'])
  })

  it('invalidate marks the namespace partial key stale and leaves other queries alone', async () => {
    const wrapper = makeWrapper()
    const { fetchPage } = makePager(3)
    const namespace = makeNamespace(fetchPage)
    const { result, rerender } = renderHook(
      () =>
        useAdminInfiniteList({
          namespace,
          pageSize: 2,
          buildInput: (offset) => ({ offset, limit: 2 }),
          selectRows: (page) => page.rows,
          noun: 'admin.list.noun.tags',
        }),
      { wrapper },
    )

    await waitFor(() => expect(rowIds(result)).toEqual(['r0', 'r1']))
    wrapper.queryClient.setQueryData(['other', 'query'], { kept: true })

    const invalidate = result.current.invalidate
    rerender()
    expect(result.current.invalidate).toBe(invalidate)

    act(() => {
      result.current.invalidate()
    })
    expect(wrapper.queryClient.getQueryState(['test', 'admin-infinite-list'])?.isInvalidated).toBe(true)
    expect(wrapper.queryClient.getQueryState(['other', 'query'])?.isInvalidated).toBe(false)
  })
})

describe('ui/admin/shared/useAdminInfiniteList — list error toast', () => {
  it('interpolates the translated noun into the zh-CN title', async () => {
    clearTestToasts()
    const fetchPage = vi.fn(() => Promise.reject(new Error('网络中断')))
    renderList({ pageSize: 2, fetchPage, noun: 'admin.list.noun.tags' })

    await waitFor(() =>
      expect(toastSnapshots('error')).toContainEqual(
        expect.objectContaining({ title: '加载标签列表失败', description: '网络中断' }),
      ),
    )
  })

  it('translates both the title and the noun for en-US', async () => {
    clearTestToasts()
    const fetchPage = vi.fn(() => Promise.reject(new Error('Network down')))
    renderList({ pageSize: 2, fetchPage, locale: 'en-US', noun: 'admin.list.noun.pages' })

    await waitFor(() =>
      expect(toastSnapshots('error')).toContainEqual(
        expect.objectContaining({ title: 'Failed to load the pages list', description: 'Network down' }),
      ),
    )
  })

  it('stays silent when the caller surfaces errors inline (no noun)', async () => {
    clearTestToasts()
    const fetchPage = vi.fn(() => Promise.reject<TestPage>(new Error('boom')))
    const { result } = renderHook(
      () =>
        useAdminInfiniteList({
          namespace: makeNamespace(fetchPage),
          pageSize: 2,
          buildInput: (offset) => ({ offset, limit: 2 }),
          selectRows: (page) => page.rows,
        }),
      { wrapper: makeWrapper() },
    )

    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(toastSnapshots('error')).toHaveLength(0)
  })
})
