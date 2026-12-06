// @vitest-environment happy-dom
import type { ReactElement, ReactNode } from 'react'

import { tZhCN } from '@kobato/api/tests/utils/i18n'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render as rtlRender, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { useEffect } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import type { CommentFilterFieldKey } from '@/ui/comments/filter-fields'
import type { FilterFieldSpec } from '@/ui/design/components/filter-bar/types'
import type { FilterUrlCodec } from '@/ui/design/lib/use-filter-pills-url'

const { useFilterPillsUrl } = await import('@/ui/design/lib/use-filter-pills-url')
const { buildPostFilterFields, postFiltersUrlCodec } = await import('@/ui/posts/filter-fields')

const { buildCommentFilterFields, commentFiltersFromSearch, commentFiltersToSearch, commentFiltersUrlCodec } =
  await import('@/ui/comments/filter-fields')

const COMMENT_FILTER_FIELDS = buildCommentFilterFields(tZhCN)
const POST_FILTER_FIELDS = buildPostFilterFields(
  {
    categories: [{ id: 'c-1', name: '前端' }],
    tags: ['react'],
    authors: [{ id: 'u-1', name: '雨帆' }],
  },
  tZhCN,
)

function Probe<K extends string>({
  sinkRef,
  fields,
  codec,
}: {
  sinkRef: { current: ReturnType<typeof useFilterPillsUrl<K>> | null }
  fields: readonly FilterFieldSpec<K>[]
  codec: FilterUrlCodec<K>
}) {
  const pills = useFilterPillsUrl({ fields, codec })
  useEffect(() => {
    sinkRef.current = pills
  })
  return null
}

function setup<K extends string>(initialPath: string, fields: readonly FilterFieldSpec<K>[], codec: FilterUrlCodec<K>) {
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
  const sinkRef: { current: ReturnType<typeof useFilterPillsUrl<K>> | null } = { current: null }
  const router = createMemoryRouter(
    [{ path: '*', element: <Probe sinkRef={sinkRef} fields={fields} codec={codec} /> }],
    { initialEntries: [initialPath] },
  )
  const render = (ui: ReactElement) =>
    rtlRender(ui, { wrapper: ({ children }: { children: ReactNode }) => wrapWithI18n(children) })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { router, sink: sinkRef }
}

function flush() {
  return act(async () => {
    await Promise.resolve()
  })
}

describe('useFilterPillsUrl — the URL is the source of truth', () => {
  it('seeds the pills from the URL on mount', () => {
    const { router, sink } = setup(
      '/admin/comments?status=approved&pageKey=p-1&userId=42',
      COMMENT_FILTER_FIELDS,
      commentFiltersUrlCodec,
    )
    expect(sink.current!.filters).toEqual([
      { field: 'status', value: 'approved', label: '已审核' },
      { field: 'page', value: 'p-1', label: 'p-1' },
      { field: 'author', value: '42', label: '42' },
    ])
    expect(router.state.location.search).toBe('?status=approved&pageKey=p-1&userId=42')
  })

  it('keeps the URL-seeded filters from a shared link without rewriting them', async () => {
    const { router, sink } = setup('/admin/comments?status=approved', COMMENT_FILTER_FIELDS, commentFiltersUrlCodec)
    const navigateSpy = vi.spyOn(router, 'navigate')
    expect(sink.current!.filters).toEqual([{ field: 'status', value: 'approved', label: '已审核' }])
    await flush()
    expect(navigateSpy).not.toHaveBeenCalled()
    expect(router.state.location.search).toBe('?status=approved')
    expect(sink.current!.filters).toHaveLength(1)
  })

  it('writes a pill change back with replace so back leaves the pre-write entry', async () => {
    const { router, sink } = setup('/comments', COMMENT_FILTER_FIELDS, commentFiltersUrlCodec)
    await act(async () => {
      await router.navigate('/comments')
    })
    const navigateSpy = vi.spyOn(router, 'navigate')

    act(() => {
      sink.current!.dispatch({ type: 'addFilter', field: 'status', value: 'pending', label: '待审核' })
    })
    await waitFor(() => expect(router.state.location.search).toBe('?status=pending'))
    expect(navigateSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ replace: true, preventScrollReset: true }),
    )
    expect(sink.current!.filters).toEqual([{ field: 'status', value: 'pending', label: '待审核' }])

    await act(async () => {
      await router.navigate(-1)
    })
    navigateSpy.mockClear()
    expect(router.state.location.search).toBe('')
    expect(sink.current!.filters).toEqual([])
    await flush()
    expect(navigateSpy).not.toHaveBeenCalled()
    expect(router.state.location.search).toBe('')
  })

  it('re-syncs the pills when the location changes from outside, without a loop', async () => {
    const { router, sink } = setup(
      '/admin/comments?status=pending&q=hello',
      COMMENT_FILTER_FIELDS,
      commentFiltersUrlCodec,
    )
    const navigateSpy = vi.spyOn(router, 'navigate')
    expect(sink.current!.filters).toHaveLength(2)

    await act(async () => {
      await router.navigate('/admin/comments')
    })
    expect(router.state.location.search).toBe('')
    expect(sink.current!.filters).toEqual([])
    await flush()
    expect(navigateSpy).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ replace: true, preventScrollReset: true }),
    )
    expect(router.state.location.search).toBe('')
    expect(sink.current!.filters).toEqual([])

    await act(async () => {
      await router.navigate('/admin/comments?status=deleteRequested')
    })
    expect(router.state.location.search).toBe('?status=deleteRequested')
    expect(sink.current!.filters).toEqual([{ field: 'status', value: 'deleteRequested', label: '申请删除' }])
    await flush()
    expect(navigateSpy).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ replace: true, preventScrollReset: true }),
    )
    expect(router.state.location.search).toBe('?status=deleteRequested')
  })

  it('normalizes a codec default once and then holds the URL stable', async () => {
    const { router, sink } = setup('/comments?date=2026-06-01', COMMENT_FILTER_FIELDS, commentFiltersUrlCodec)
    const navigateSpy = vi.spyOn(router, 'navigate')
    expect(sink.current!.filters).toHaveLength(1)
    await waitFor(() => expect(router.state.location.search).toBe('?date=2026-06-01&dateOp=is-or-less'))
    await flush()
    expect(navigateSpy).not.toHaveBeenCalled()
    expect(router.state.location.search).toBe('?date=2026-06-01&dateOp=is-or-less')
    expect(sink.current!.filters).toHaveLength(1)
  })

  it('asks the codec with the current search when a pill changes', async () => {
    const toSearch = vi.fn(commentFiltersToSearch)
    const codec: FilterUrlCodec<CommentFilterFieldKey> = { fromSearch: commentFiltersFromSearch, toSearch }
    const { router, sink } = setup('/comments', COMMENT_FILTER_FIELDS, codec)

    act(() => {
      sink.current!.dispatch({ type: 'addFilter', field: 'status', value: 'pending', label: '待审核' })
    })
    await waitFor(() => expect(router.state.location.search).toBe('?status=pending'))
    expect(toSearch).toHaveBeenCalledWith([{ field: 'status', value: 'pending', label: '待审核' }], '')
  })
})

describe('useFilterPillsUrl — posts codec re-sync', () => {
  it('adds URL-backed pills that are not active yet', async () => {
    const { router, sink } = setup('/admin/posts', POST_FILTER_FIELDS, postFiltersUrlCodec)
    await act(async () => {
      await router.navigate('/admin/posts?status=draft&tag=react')
    })
    expect(sink.current!.filters).toEqual([
      { field: 'status', value: 'draft', label: '草稿' },
      { field: 'tag', value: 'react', label: 'react' },
    ])
    expect(router.state.location.search).toBe('?status=draft&tag=react')
  })

  it('removes URL-backed pills the URL no longer carries', async () => {
    const { router, sink } = setup('/admin/posts?status=draft&category=c-1', POST_FILTER_FIELDS, postFiltersUrlCodec)
    await act(async () => {
      await router.navigate('/admin/posts?tag=react')
    })
    expect(sink.current!.filters).toEqual([{ field: 'tag', value: 'react', label: 'react' }])
    expect(router.state.location.search).toBe('?tag=react')
  })

  it('keeps pill order and UI-local pills when the URL changes status', async () => {
    const { router, sink } = setup('/admin/posts?status=draft&tag=react', POST_FILTER_FIELDS, postFiltersUrlCodec)
    act(() => {
      sink.current!.dispatch({ type: 'addFilter', field: 'author', value: 'u-1', label: '雨帆' })
    })
    expect(router.state.location.search).toBe('?status=draft&tag=react')

    await act(async () => {
      await router.navigate('/admin/posts?status=published&tag=react')
    })
    expect(sink.current!.filters.map((filter) => filter.field)).toEqual(['status', 'tag', 'author'])
    expect(sink.current!.filters[0]?.value).toBe('published')
    expect(sink.current!.filters.find((filter) => filter.field === 'author')).toEqual({
      field: 'author',
      value: 'u-1',
      label: '雨帆',
    })
    expect(router.state.location.search).toBe('?status=published&tag=react')
  })

  it('leaves matching pills untouched when only unrelated params change', async () => {
    const { router, sink } = setup(
      '/admin/posts?status=published&from=dashboard',
      POST_FILTER_FIELDS,
      postFiltersUrlCodec,
    )
    expect(sink.current!.filters).toEqual([{ field: 'status', value: 'published', label: '已发布' }])
    await act(async () => {
      await router.navigate('/admin/posts?status=published')
    })
    expect(sink.current!.filters).toEqual([{ field: 'status', value: 'published', label: '已发布' }])
    expect(router.state.location.search).toBe('?status=published')
  })
})
