// @vitest-environment happy-dom

import type { ReactElement, ReactNode } from 'react'

import { tZhCN } from '@kobato/api/tests/utils/i18n'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render as rtlRender, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { useEffect } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import type { CommentFilterFieldKey, CommentsFilterQuery } from '@/ui/comments/filter-fields'
import type { AdminListPageShape } from '@/ui/design/lib/use-admin-infinite-list'
import type { ListFilterCodec, ListPageHeaderFilters, ListPageSource } from '@/ui/design/lib/use-list-page'

const { useFilterPills } = await import('@/ui/design/lib/use-filter-pills')
const { useListPage } = await import('@/ui/design/lib/use-list-page')
const { buildCommentFilterFields, commentFilterCodec } = await import('@/ui/comments/filter-fields')

const COMMENT_FILTER_FIELDS = buildCommentFilterFields(tZhCN)

type Pills = ReturnType<typeof useFilterPills<CommentFilterFieldKey>>

interface ListPageSink {
  pills: Pills
  query: CommentsFilterQuery
  headerFilters: ListPageHeaderFilters
}

function commentsListSource() {
  return {
    namespace: orpcQuery.admin.comments.loadAll,
    pageSize: 10,
    buildInput: (offset: number, query: CommentsFilterQuery) => ({ offset, limit: 10, ...query }),
    selectRows: () => [],
    noun: 'admin.list.noun.comments',
  } as const
}

function Probe<TInput, TPage extends AdminListPageShape, TRow>({
  sinkRef,
  fields,
  codec,
  source,
}: {
  sinkRef: { current: ListPageSink | null }
  fields: typeof COMMENT_FILTER_FIELDS
  codec: ListFilterCodec<CommentFilterFieldKey, CommentsFilterQuery>
  source: ListPageSource<CommentsFilterQuery, TInput, TPage, TRow>
}) {
  const page = useListPage({ fields, codec, source })
  useEffect(() => {
    sinkRef.current = { pills: page.pills, query: page.query, headerFilters: page.headerFilters }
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
  const sink: { current: ListPageSink | null } = { current: null }
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <Probe
            sinkRef={sink}
            fields={COMMENT_FILTER_FIELDS}
            codec={commentFilterCodec}
            source={commentsListSource()}
          />
        ),
      },
    ],
    {
      initialEntries: [initialPath],
    },
  )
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

describe('useListPage + commentFilterCodec', () => {
  it('Back restores the previous filters and the write-back does not overwrite the popped URL', async () => {
    const { router, sink } = setup('/comments')
    await act(async () => {
      await router.navigate('/comments')
    })

    act(() => {
      sink.current!.pills.dispatch({ type: 'addFilter', field: 'status', value: 'pending', label: '待审核' })
    })
    await waitFor(() => expect(router.state.location.search).toBe('?status=pending'))

    await act(async () => {
      await router.navigate(-1)
    })
    expect(router.state.location.search).toBe('')
    expect(sink.current!.pills.filters).toEqual([])
    await flush()
    expect(router.state.location.search).toBe('')
  })

  it('Back to a filtered entry reseeds those filters without rewriting the URL', async () => {
    const { router, sink } = setup('/comments')

    act(() => {
      sink.current!.pills.dispatch({ type: 'addFilter', field: 'status', value: 'pending', label: '待审核' })
    })
    await waitFor(() => expect(router.state.location.search).toBe('?status=pending'))

    await act(async () => {
      await router.navigate('/comments')
    })
    act(() => {
      sink.current!.pills.dispatch({ type: 'addFilter', field: 'status', value: 'approved', label: '已审核' })
    })
    await waitFor(() => expect(router.state.location.search).toBe('?status=approved'))

    await act(async () => {
      await router.navigate(-1)
    })
    expect(router.state.location.search).toBe('?status=pending')
    expect(sink.current!.pills.filters).toEqual([{ field: 'status', value: 'pending', label: '待审核' }])
    await flush()
    expect(router.state.location.search).toBe('?status=pending')
  })

  it('keeps the URL-seeded filters from a shared link (mount seeding preserved)', async () => {
    const { router, sink } = setup('/comments?status=approved')
    expect(sink.current!.pills.filters).toEqual([{ field: 'status', value: 'approved', label: '已审核' }])
    await flush()
    expect(router.state.location.search).toBe('?status=approved')
    expect(sink.current!.pills.filters).toHaveLength(1)
  })
})
