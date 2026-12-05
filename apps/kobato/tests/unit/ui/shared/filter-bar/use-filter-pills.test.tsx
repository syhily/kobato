// @vitest-environment happy-dom
import type { ReactNode } from 'react'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { tZhCN } from '@kobato/api/tests/utils/i18n'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { installStubKobato, type StubbedKobato } from '@tests/utils/stub-kobato'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CommentFilterFieldKey } from '@/ui/comments/filter-fields'
import type { ActiveFilter } from '@/ui/design/components/filter-bar/filter-pills-reducer'

const { buildCommentFilterFields } = await import('@/ui/comments/filter-fields')
const { useFilterPills } = await import('@/ui/design/lib/use-filter-pills')

type SearchInput = { key?: string; q?: string }

let seam: StubbedKobato
let searchPagesAnswer: (input: SearchInput) => unknown

beforeEach(() => {
  searchPagesAnswer = () => ({ pages: [] })
  seam = installStubKobato({
    'admin.comments.searchPages': (input) => searchPagesAnswer(unsafeCast<SearchInput>(input)),
    'admin.comments.searchAuthors': () => ({ authors: [] }),
  })
})

const COMMENT_FILTER_FIELDS = buildCommentFilterFields(tZhCN)

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }
}

function renderPills(options: Parameters<typeof useFilterPills<CommentFilterFieldKey>>[0]) {
  return renderHook(() => useFilterPills(options), { wrapper: makeWrapper() })
}

describe('useFilterPills — uncontrolled reducer', () => {
  it('adds, replaces (one pill per field), removes and clears filters', () => {
    const { result } = renderPills({ fields: COMMENT_FILTER_FIELDS, initial: [] })

    act(() => result.current.dispatch({ type: 'addFilter', field: 'status', value: 'pending', label: '待审核' }))
    act(() => result.current.dispatch({ type: 'addFilter', field: 'author', value: 'u1', label: 'Alice' }))
    expect(result.current.filters).toEqual([
      { field: 'status', value: 'pending', label: '待审核' },
      { field: 'author', value: 'u1', label: 'Alice' },
    ])
    expect(result.current.hasFilters).toBe(true)

    act(() => result.current.dispatch({ type: 'addFilter', field: 'status', value: 'approved', label: '已审核' }))
    expect(result.current.filters).toEqual([
      { field: 'status', value: 'approved', label: '已审核' },
      { field: 'author', value: 'u1', label: 'Alice' },
    ])

    act(() => result.current.dispatch({ type: 'removeFilter', field: 'author' }))
    expect(result.current.filters).toEqual([{ field: 'status', value: 'approved', label: '已审核' }])

    act(() => result.current.dispatch({ type: 'clearFilters' }))
    expect(result.current.filters).toEqual([])
    expect(result.current.hasFilters).toBe(false)
  })
})

describe('useFilterPills — controlled mode', () => {
  it('notifies onChange with the produced state and adopts external value changes', async () => {
    const onChange = vi.fn()
    const pending: ActiveFilter<CommentFilterFieldKey>[] = [{ field: 'status', value: 'pending', label: '待审核' }]
    const { result, rerender } = renderHook(
      ({ value }: { value: ActiveFilter<CommentFilterFieldKey>[] }) =>
        useFilterPills({ fields: COMMENT_FILTER_FIELDS, value, onChange }),
      { wrapper: makeWrapper(), initialProps: { value: pending } },
    )

    expect(result.current.filters).toEqual(pending)

    act(() => result.current.dispatch({ type: 'removeFilter', field: 'status' }))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith([], { type: 'removeFilter', field: 'status' }))
    expect(result.current.filters).toEqual([])

    const fromUrl: ActiveFilter<CommentFilterFieldKey>[] = [{ field: 'page', value: 'p1', label: 'Hello' }]
    rerender({ value: fromUrl })
    expect(result.current.filters).toEqual(fromUrl)
  })

  it('keeps a transient empty text pill that maps to no URL change', () => {
    const onChange = vi.fn()
    const { result } = renderHook(() => useFilterPills({ fields: COMMENT_FILTER_FIELDS, value: [], onChange }), {
      wrapper: makeWrapper(),
    })

    act(() =>
      result.current.dispatch({
        type: 'addFilter',
        field: 'text',
        value: JSON.stringify({ op: 'contains', value: '' }),
        label: '内容',
      }),
    )
    expect(result.current.filters).toEqual([
      { field: 'text', value: JSON.stringify({ op: 'contains', value: '' }), label: '内容' },
    ])
  })
})

describe('useFilterPills — queryInput merging', () => {
  it('merges every active field’s toQuery patch', () => {
    const { result } = renderPills({
      fields: COMMENT_FILTER_FIELDS,
      initial: [
        { field: 'status', value: 'pending', label: '待审核' },
        { field: 'page', value: 'page-1', label: 'Page' },
        { field: 'author', value: 'user-42', label: 'Author' },
        { field: 'text', value: JSON.stringify({ op: 'contains', value: 'foo' }), label: 'Text' },
        { field: 'date', value: JSON.stringify({ date: '2024-03-15', op: 'is-greater' }), label: 'Date' },
      ],
    })

    const expectedEnd = new Date('2024-03-15')
    expectedEnd.setHours(23, 59, 59, 999)
    expect(result.current.queryInput()).toEqual({
      status: 'pending',
      pageKey: 'page-1',
      userId: 'user-42',
      q: 'foo',
      match: 'contains',
      createdAfter: expectedEnd.toISOString(),
    })
  })

  it('contributes nothing for empty codec defaults (fresh instant-added pills)', () => {
    const { result } = renderPills({
      fields: COMMENT_FILTER_FIELDS,
      initial: [
        { field: 'text', value: JSON.stringify({ op: 'contains', value: '' }), label: '内容' },
        { field: 'date', value: JSON.stringify({ date: '', op: 'is-or-less' }), label: '时间' },
      ],
    })
    expect(result.current.queryInput()).toEqual({})
  })
})

describe('useFilterPills — codec fallbacks', () => {
  it('falls back to the editor default on malformed JSON and never throws', () => {
    const { result } = renderPills({
      fields: COMMENT_FILTER_FIELDS,
      initial: [
        { field: 'text', value: '{not json', label: '内容' },
        { field: 'date', value: '{"op":"bogus"}', label: '时间' },
      ],
    })

    expect(result.current.text('text')).toEqual({ op: 'contains', value: '' })
    expect(result.current.dateSingle('date')).toBeNull()
    expect(result.current.dateRange('date')).toBeNull()
    expect(result.current.queryInput()).toEqual({})
  })

  it('returns the parsed codec values through the typed accessors', () => {
    const { result } = renderPills({
      fields: COMMENT_FILTER_FIELDS,
      initial: [
        { field: 'text', value: JSON.stringify({ op: 'does-not-contain', value: 'foo' }), label: 'Text' },
        { field: 'date', value: JSON.stringify({ date: '2024-03-15', op: 'is-or-less' }), label: 'Date' },
      ],
    })
    expect(result.current.text('text')).toEqual({ op: 'does-not-contain', value: 'foo' })
    expect(result.current.dateSingle('date')).toEqual({ date: '2024-03-15', op: 'is-or-less' })
  })
})

describe('useFilterPills — async search', () => {
  it('debounces the search input before re-firing the field query', async () => {
    vi.useFakeTimers()
    try {
      searchPagesAnswer = () => ({ pages: [{ key: 'p1', title: 'Hello' }] })
      const { result } = renderPills({ fields: COMMENT_FILTER_FIELDS, initial: [] })

      await act(async () => {
        await vi.advanceTimersByTimeAsync(300)
      })
      expect(result.current.bar.search.page?.items).toEqual([{ value: 'p1', label: 'Hello' }])
      expect(seam.callsFor('admin.comments.searchPages')).toContainEqual({})

      act(() => result.current.bar.search.page?.setQuery('sec'))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50)
      })
      expect(seam.callsFor('admin.comments.searchPages')).not.toContainEqual({ q: 'sec' })

      await act(async () => {
        await vi.advanceTimersByTimeAsync(500)
      })
      expect(seam.callsFor('admin.comments.searchPages')).toContainEqual({ q: 'sec' })
    } finally {
      vi.useRealTimers()
    }
  })

  it('pins the selected value into the search items when it is not in the fetched window', async () => {
    searchPagesAnswer = (input) =>
      Promise.resolve(
        input.key === 'pinned'
          ? { pages: [{ key: 'pinned', title: 'Pinned Page' }] }
          : { pages: [{ key: 'p1', title: 'Hello' }] },
      )
    const { result } = renderPills({
      fields: COMMENT_FILTER_FIELDS,
      initial: [{ field: 'page', value: 'pinned', label: 'Pinned Page' }],
    })

    await waitFor(() =>
      expect(result.current.bar.search.page?.items).toEqual([
        { value: 'pinned', label: 'Pinned Page' },
        { value: 'p1', label: 'Hello' },
      ]),
    )
  })

  it('rehydrates a URL-restored pill label via resolveOptions → renameFilter', async () => {
    searchPagesAnswer = (input) =>
      Promise.resolve(input.key ? { pages: [{ key: 'p1', title: 'Hello World' }] } : { pages: [] })
    const { result } = renderPills({
      fields: COMMENT_FILTER_FIELDS,
      initial: [{ field: 'page', value: 'p1', label: 'p1' }],
    })

    await waitFor(() => expect(result.current.filters[0]?.label).toBe('Hello World'))
    expect(seam.callsFor('admin.comments.searchPages')).toContainEqual({ key: 'p1' })
  })

  it('falls back to the raw value when the title is empty (无标题)', async () => {
    searchPagesAnswer = (input) => Promise.resolve(input.key ? { pages: [{ key: 'p1', title: null }] } : { pages: [] })
    const { result } = renderPills({
      fields: COMMENT_FILTER_FIELDS,
      initial: [{ field: 'page', value: 'p1', label: 'p1' }],
    })

    await waitFor(() => expect(result.current.filters[0]?.label).toBe('无标题'))
  })
})
