// @vitest-environment happy-dom

import type { ReactElement, ReactNode } from 'react'

import { tZhCN } from '@kobato/api/tests/utils/i18n'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render as rtlRender, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { useEffect } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import type { CommentFilterFieldKey } from '@/ui/comments/filter-fields'

const { buildCommentFilterFields, commentFiltersUrlCodec } = await import('@/ui/comments/filter-fields')
const { useFilterPillsUrl } = await import('@/ui/design/lib/use-filter-pills-url')

const COMMENT_FILTER_FIELDS = buildCommentFilterFields(tZhCN)

type Pills = ReturnType<typeof useFilterPillsUrl<CommentFilterFieldKey>>

function Probe({ sinkRef }: { sinkRef: { current: Pills | null } }) {
  const pills = useFilterPillsUrl({ fields: COMMENT_FILTER_FIELDS, codec: commentFiltersUrlCodec })
  useEffect(() => {
    sinkRef.current = pills
  })
  return null
}

function setup(initialPath: string) {
  installStubKobato({
    'admin.comments.loadAll': () => ({
      comments: [],
      total: 0,
      hasMore: false,
      statusCounts: { all: 0, pending: 0, approved: 0, deleteRequested: 0 },
    }),
    'admin.comments.approve': () => undefined,
    'admin.comments.delete': () => undefined,
    'admin.comments.approveCommentDeletion': () => undefined,
    'admin.comments.searchPages': () => ({ pages: [] }),
    'admin.comments.searchAuthors': () => ({ authors: [] }),
  })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  const sink: { current: Pills | null } = { current: null }
  const router = createMemoryRouter([{ path: '*', element: <Probe sinkRef={sink} /> }], {
    initialEntries: [initialPath],
  })
  const render = (ui: ReactElement) =>
    rtlRender(ui, { wrapper: ({ children }: { children: ReactNode }) => wrapWithI18n(children) })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { router, sink }
}

const flush = () =>
  act(async () => {
    await Promise.resolve()
  })

describe('useFilterPillsUrl + commentFiltersUrlCodec', () => {
  it('Back restores the previous filters and the write-back does not overwrite the popped URL', async () => {
    const { router, sink } = setup('/comments')
    await act(async () => {
      await router.navigate('/comments')
    })

    act(() => {
      sink.current!.dispatch({ type: 'addFilter', field: 'status', value: 'pending', label: '待审核' })
    })
    await waitFor(() => expect(router.state.location.search).toBe('?status=pending'))

    await act(async () => {
      await router.navigate(-1)
    })
    expect(router.state.location.search).toBe('')
    expect(sink.current!.filters).toEqual([])
    await flush()
    expect(router.state.location.search).toBe('')
  })

  it('Back to a filtered entry reseeds those filters without rewriting the URL', async () => {
    const { router, sink } = setup('/comments')

    act(() => {
      sink.current!.dispatch({ type: 'addFilter', field: 'status', value: 'pending', label: '待审核' })
    })
    await waitFor(() => expect(router.state.location.search).toBe('?status=pending'))

    await act(async () => {
      await router.navigate('/comments')
    })
    act(() => {
      sink.current!.dispatch({ type: 'addFilter', field: 'status', value: 'approved', label: '已审核' })
    })
    await waitFor(() => expect(router.state.location.search).toBe('?status=approved'))

    await act(async () => {
      await router.navigate(-1)
    })
    expect(router.state.location.search).toBe('?status=pending')
    expect(sink.current!.filters).toEqual([{ field: 'status', value: 'pending', label: '待审核' }])
    await flush()
    expect(router.state.location.search).toBe('?status=pending')
  })

  it('keeps the URL-seeded filters from a shared link (mount seeding preserved)', async () => {
    const { router, sink } = setup('/comments?status=approved')
    expect(sink.current!.filters).toEqual([{ field: 'status', value: 'approved', label: '已审核' }])
    await flush()
    expect(router.state.location.search).toBe('?status=approved')
    expect(sink.current!.filters).toHaveLength(1)
  })
})
