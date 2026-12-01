import type { Transform } from '@dnd-kit/utilities'
import type { AdminCategoryDto } from '@kobato/api/contracts/admin/categories'
import type { MutationMockSlot, QueryClientMockSlot, QueryMockSlot } from '@tests/utils/query-mocks'
import type { ReactNode } from 'react'

import { orpcQuery } from '@kobato/api/browser/orpc-query'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { renderInRouter, stableHtml } from '@kobato/ui/tests/utils/render'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { CategoriesView } from '@/ui/categories/CategoriesView'

interface CapturedMutationOptions {
  onMutate?: (variables: { orderedIds: string[] }) => void
  onSuccess?: (payload: unknown) => void
  onError?: (error: Error) => void
}

const mutationCalls = vi.hoisted(() => {
  const captured: CapturedMutationOptions[] = []
  return { captured }
})

const queryMocks = vi.hoisted(() => {
  const mocks: {
    query: QueryMockSlot
    mutation: MutationMockSlot
    queryClient: QueryClientMockSlot
  } = {
    query: {
      data: null,
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    },
    mutation: {
      mutate: vi.fn(),
      mutateAsync: vi.fn(),
      isPending: false,
      isError: false,
      isSuccess: false,
      error: null,
    },
    queryClient: {
      invalidateQueries: vi.fn(),
      setQueryData: vi.fn(),
      removeQueries: vi.fn(),
      cancelQueries: vi.fn(),
    },
  }
  return mocks
})

vi.mock('@tanstack/react-query', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-query')>('@tanstack/react-query')
  return {
    ...actual,
    useQuery: () => queryMocks.query,
    useMutation: (options: CapturedMutationOptions) => {
      mutationCalls.captured.push(options)
      return queryMocks.mutation
    },
    useQueryClient: () => queryMocks.queryClient,
  }
})

vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: { children: ReactNode }) => children,
  PointerSensor: class PointerSensor {
    sensorId = 'pointer'
  },
  KeyboardSensor: class KeyboardSensor {
    sensorId = 'keyboard'
  },
  useSensor: () => ({}),
  useSensors: (...sensors: unknown[]) => sensors,
  closestCenter: () => ({}),
}))
vi.mock('@dnd-kit/sortable', () => ({
  SortableContext: ({ children }: { children: ReactNode }) => children,
  sortableKeyboardCoordinates: {},
  verticalListSortingStrategy: {},
  useSortable: () => ({
    attributes: { 'aria-roledescription': 'sortable' },
    listeners: {},
    setNodeRef: () => undefined,
    transform: null,
    transition: null,
    isDragging: false,
  }),
}))
vi.mock('@dnd-kit/utilities', () => ({
  CSS: {
    Transform: {
      toString: (t: Transform | null | undefined) => (t ? `translate3d(${t.x}px, ${t.y}px, 0)` : ''),
    },
  },
}))
vi.mock('@dnd-kit/modifiers', () => ({
  restrictToVerticalAxis: () => ({}),
}))

vi.mock('@kobato/ui/components/dialog', () => import('@tests/utils/dialog'))

function makeCategory(overrides: Partial<AdminCategoryDto> = {}): AdminCategoryDto {
  return {
    id: 'cat-1',
    name: '前端',
    slug: 'frontend',
    cover: '/images/cover.png',
    og: null,
    description: '前端相关',
    sortOrder: 0,
    postCount: 4,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-02T00:00:00.000Z',
    ...overrides,
  }
}

describe('snapshot: CategoriesView branches', () => {
  beforeEach(() => {
    mutationCalls.captured = []
    queryMocks.query = {
      data: null,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
      isLoading: false,
      isPending: false,
      isError: false,
    }
    queryMocks.mutation = {
      mutate: vi.fn(),
      mutateAsync: vi.fn(),
      isPending: false,
      isError: false,
      isSuccess: false,
      error: null,
    }
    queryMocks.queryClient = {
      invalidateQueries: vi.fn(),
      setQueryData: vi.fn(),
      removeQueries: vi.fn(),
      cancelQueries: vi.fn(),
    }
  })

  it('renders populated rows via the rows.map callback inside SortableContext', () => {
    const a = makeCategory({ id: 'cat-1', name: '前端', slug: 'frontend', sortOrder: 0, postCount: 4 })
    const b = makeCategory({ id: 'cat-2', name: '随笔', slug: 'essay', sortOrder: 1, postCount: 7 })
    queryMocks.query = {
      ...queryMocks.query,
      data: { categories: [a, b], total: 2 },
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    const html = stableHtml(renderInRouter(<CategoriesView />, '/admin/taxonomy/categories'))
    expect(html).toContain('前端')
    expect(html).toContain('随笔')
    expect(html).toContain('4 篇')
    expect(html).toContain('7 篇')
    expect(html).toContain('分类管理')
  })

  it('renders the empty-state branch once the list resolves without rows', () => {
    queryMocks.query = {
      ...queryMocks.query,
      isFetching: false,
      isLoading: false,
      isPending: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    const html = stableHtml(renderInRouter(<CategoriesView />, '/admin/taxonomy/categories'))
    expect(html).toContain('未找到分类')
  })

  it('still renders the chrome when the list query errors (toast path)', () => {
    queryMocks.query = {
      ...queryMocks.query,
      error: new Error('kaboom'),
      data: null,
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    }
    const html = stableHtml(renderInRouter(<CategoriesView />, '/admin/taxonomy/categories'))
    expect(html).toContain('分类管理')
    expect(html).toContain('未找到分类')
  })

  it('invalidates the categories list when a delete succeeds so the row disappears', () => {
    const a = makeCategory({ id: 'cat-1', name: '前端', slug: 'frontend' })
    queryMocks.query = {
      ...queryMocks.query,
      data: { categories: [a], total: 1 },
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    renderInRouter(<CategoriesView />, '/admin/taxonomy/categories')
    const deleteOptions = mutationCalls.captured[0]
    expect(deleteOptions).toBeDefined()
    deleteOptions.onSuccess?.({})
    expect(toast.success).toHaveBeenCalledWith('已删除分类')
    expect(queryMocks.queryClient.invalidateQueries).toHaveBeenCalledTimes(1)
    expect(queryMocks.queryClient.invalidateQueries).toHaveBeenCalledWith({
      queryKey: orpcQuery.admin.categories.list.key(),
    })
  })

  it('reorder onMutate writes the optimistic order into the list cache', () => {
    const a = makeCategory({ id: 'cat-1', name: '前端', sortOrder: 0 })
    const b = makeCategory({ id: 'cat-2', name: '随笔', sortOrder: 1 })
    queryMocks.query = {
      ...queryMocks.query,
      data: { categories: [a, b], total: 2 },
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    renderInRouter(<CategoriesView />, '/admin/taxonomy/categories')
    const reorderOptions = mutationCalls.captured[1]
    expect(reorderOptions).toBeDefined()
    reorderOptions.onMutate?.({ orderedIds: ['cat-2', 'cat-1'] })
    expect(queryMocks.queryClient.setQueryData).toHaveBeenCalledTimes(1)
    const [, next] = unsafeCast<[unknown, { categories: AdminCategoryDto[]; total: number }]>(
      queryMocks.queryClient.setQueryData.mock.calls[0],
    )
    expect(next.total).toBe(2)
    expect(next.categories.map((row) => row.id)).toEqual(['cat-2', 'cat-1'])
    expect(next.categories.map((row) => row.sortOrder)).toEqual([0, 1])
  })
})
