import type { AdminCategoryDto } from '@kobato/api/contracts/admin/categories'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { makeAdminCategory } from '@kobato/api/tests/utils/catalog'
import { renderInRouter, renderToHtml, stableHtml } from '@kobato/ui/tests/utils/render'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { type ReactNode, useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { CategoriesView } from '@/ui/categories/CategoriesView'
import { CategoriesSkeleton, CategoryRow } from '@/ui/categories/CategoryRow'
import { EditCategoryDialog } from '@/ui/categories/EditCategoryDialog'

const queryMocks = typedQueryMocks()

queryMocks.query = {
  data: null,
  isPending: false,
  isFetching: false,
  error: null,
  refetch: vi.fn(),
  isLoading: false,
  isError: false,
}

queryMocks.mutation = {
  mutate: vi.fn(),
  isPending: false,
  mutateAsync: vi.fn(),
  isError: false,
  isSuccess: false,
  error: null,
}

queryMocks.infinite = {
  data: { pages: unsafeCast<unknown[]>([]) },
  isLoading: false,
  isFetching: false,
  isFetchingNextPage: false,
  hasNextPage: false,
  error: null,
  fetchNextPage: vi.fn(),
  isPending: false,
  isError: false,
  isFetchNextPageError: false,
  refetch: vi.fn(),
}

queryMocks.queryClient = {
  invalidateQueries: vi.fn(),
  setQueryData: vi.fn(),
  removeQueries: vi.fn(),
  cancelQueries: vi.fn(),
}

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
    attributes: {},
    listeners: {},
    setNodeRef: () => undefined,
    transform: null,
    transition: undefined,
    isDragging: false,
  }),
}))

vi.mock('@dnd-kit/modifiers', () => ({
  restrictToVerticalAxis: () => ({}),
}))

vi.mock('@dnd-kit/utilities', () => ({
  CSS: {
    Transform: {
      toString: (transform: { x: number; y: number } | null) =>
        transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
    },
  },
}))

vi.mock('@kobato/ui/components/dialog', () => import('@tests/utils/dialog'))

describe('snapshot: CategoriesView', () => {
  beforeEach(() => {
    queryMocks.query = {
      data: null,
      isPending: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
      isLoading: false,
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
  })

  it('renders the loading skeleton while fetching', () => {
    queryMocks.query = {
      ...queryMocks.query,
      isFetching: true,
      isLoading: false,
      isPending: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    const html = stableHtml(renderToHtml(<CategoriesView />))
    expect(html).toContain('分类管理')
    expect(html).toContain('新增分类')
    expect(html).toContain('skeleton')
  })

  it('renders the empty state when no categories exist', () => {
    queryMocks.query = {
      ...queryMocks.query,
      isFetching: false,
      isLoading: false,
      isPending: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    const html = stableHtml(renderToHtml(<CategoriesView />))
    expect(html).toContain('分类管理')
    expect(html).toContain('未找到分类')
    expect(html).toContain('新增分类')
  })

  it('renders a list of categories', () => {
    queryMocks.query = {
      ...queryMocks.query,
      isFetching: false,
      data: {
        categories: [
          makeAdminCategory({ id: 'cat-1', name: '编程', slug: 'programming', postCount: 12 }),
          makeAdminCategory({ id: 'cat-2', name: '随笔', slug: 'essays', postCount: 3 }),
        ],
        total: 2,
      },
      isLoading: false,
      isPending: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    const html = stableHtml(renderInRouter(<CategoriesView />))
    expect(html).toContain('分类管理')
    expect(html).toContain('2')
    expect(html).toContain('编程')
    expect(html).toContain('/cats/programming')
    expect(html).toContain('随笔')
    expect(html).toContain('/cats/essays')
  })
})

describe('snapshot: CategoryRow', () => {
  it('renders a category with cover, description and post count', () => {
    const category = makeAdminCategory({
      name: '编程',
      slug: 'programming',
      cover: '/images/categories/programming.jpg',
      description: '关于编程的一切',
      postCount: 12,
      sortOrder: 1,
    })
    const html = stableHtml(
      renderInRouter(
        <CategoryRow category={category} sortEnabled={true} onEdit={() => undefined} onDelete={() => undefined} />,
      ),
    )
    expect(html).toContain('编程')
    expect(html).toContain('/cats/programming')
    expect(html).toContain('关于编程的一切')
    expect(html).toContain('12 篇')
    expect(html).toContain('/images/categories/programming.jpg')
  })

  it('renders a category without cover or description', () => {
    const category = makeAdminCategory({ name: '随笔', slug: 'essays', cover: '', description: '', postCount: 3 })
    const html = stableHtml(
      renderInRouter(
        <CategoryRow category={category} sortEnabled={false} onEdit={() => undefined} onDelete={() => undefined} />,
      ),
    )
    expect(html).toContain('随笔')
    expect(html).toContain('/cats/essays')
    expect(html).toContain('3 篇')
    expect(html).not.toContain('/images/categories/')
    expect(html).toContain('cursor-not-allowed')
  })
})

describe('snapshot: CategoriesSkeleton', () => {
  it('renders placeholder rows', () => {
    const html = stableHtml(renderToHtml(<CategoriesSkeleton />))
    expect(html).toContain('skeleton')
  })
})

describe('snapshot: EditCategoryDialog', () => {
  it('renders nothing when closed', () => {
    const html = stableHtml(
      renderToHtml(<EditCategoryDialog category={undefined} onClose={() => undefined} onSaved={() => undefined} />),
    )
    expect(html).toBe('')
  })

  it('renders the new-category form when opened for creation', () => {
    function Wrapper() {
      const [target, setTarget] = useState<null | undefined>(undefined)
      if (target === undefined) {
        setTarget(null)
      }
      return <EditCategoryDialog category={target} onClose={() => undefined} onSaved={() => undefined} />
    }
    const html = stableHtml(renderToHtml(<Wrapper />))
    expect(html).toContain('新增分类')
    expect(html).toContain('category-name')
    expect(html).toContain('category-slug')
    expect(html).toContain('category-cover')
    expect(html).toContain('category-og')
    expect(html).toContain('category-description')
    expect(html).toContain('创建')
  })

  it('renders the edit form pre-filled with the existing category', () => {
    const category = makeAdminCategory({
      name: '摄影',
      slug: 'photography',
      cover: '/images/categories/photography.jpg',
      og: '/images/og/cats/photography.png',
      description: '镜头下的世界',
    })
    function Wrapper() {
      const [target, setTarget] = useState<AdminCategoryDto | undefined>(undefined)
      if (target === undefined) {
        setTarget(category)
      }
      return <EditCategoryDialog category={target} onClose={() => undefined} onSaved={() => undefined} />
    }
    const html = stableHtml(renderToHtml(<Wrapper />))
    expect(html).toContain('编辑分类')
    expect(html).toContain('category-name')
    expect(html).toContain('category-cover')
    expect(html).toContain('保存')
  })
})
