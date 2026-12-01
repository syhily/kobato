import type { AdminTagDto } from '@kobato/api/contracts/admin/tags'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { makeAdminTag } from '@kobato/api/tests/utils/catalog'
import { renderInRouter, renderToHtml, stableHtml } from '@kobato/ui/tests/utils/render'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { EditTagDialog } from '@/ui/tags/EditTagDialog'
import { TagRow, TagsSkeleton } from '@/ui/tags/TagRows'
import { TagsView } from '@/ui/tags/TagsView'

const queryMocks = typedQueryMocks()

queryMocks.mutation = {
  mutate: vi.fn(),
  isPending: false,
  mutateAsync: vi.fn(),
  isError: false,
  isSuccess: false,
  error: null,
}

queryMocks.infinite = {
  data: unsafeCast<{ pages: { tags: AdminTagDto[]; total: number; hasMore: boolean }[] } | undefined>(undefined),
  isLoading: false,
  error: null,
  hasNextPage: false,
  isFetchingNextPage: false,
  fetchNextPage: vi.fn(),
  isPending: false,
  isFetching: false,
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

vi.mock('@kobato/ui/components/dialog', () => import('@tests/utils/dialog'))

function resetInfinite(): void {
  queryMocks.infinite = {
    data: undefined,
    isLoading: false,
    error: null,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    isPending: false,
    isFetching: false,
    isError: false,
    isFetchNextPageError: false,
    refetch: vi.fn(),
  }
}

function setList(tags: AdminTagDto[], total = tags.length): void {
  queryMocks.infinite = {
    ...queryMocks.infinite,
    data: { pages: [{ tags, total, hasMore: false }] },
    isLoading: false,
    error: null,
    isPending: false,
    isFetching: false,
    isError: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    hasNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }
}

describe('snapshot: TagsView', () => {
  beforeEach(() => {
    resetInfinite()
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
    queryMocks.infinite = {
      ...queryMocks.infinite,
      isLoading: true,
      isPending: false,
      isFetching: false,
      isError: false,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
      hasNextPage: false,
      error: null,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    }
    const html = stableHtml(renderInRouter(<TagsView />))
    expect(html).toContain('标签管理')
    expect(html).toContain('skeleton')
  })

  it('renders the empty state when no tags exist', () => {
    setList([])
    const html = stableHtml(renderInRouter(<TagsView />))
    expect(html).toContain('标签管理')
    expect(html).toContain('未找到标签')
    expect(html).toContain('新增标签')
  })

  it('renders a list of tags', () => {
    setList([
      makeAdminTag({ id: 'tag-1', name: 'React', slug: 'react', postCount: 8 }),
      makeAdminTag({ id: 'tag-2', name: 'TypeScript', slug: 'typescript', postCount: 5 }),
    ])
    const html = stableHtml(renderInRouter(<TagsView />))
    expect(html).toContain('标签管理')
    expect(html).toContain('2')
    expect(html).toContain('React')
    expect(html).toContain('/admin/posts?tag=React')
    expect(html).toContain('TypeScript')
    expect(html).toContain('/admin/posts?tag=TypeScript')
  })
})

describe('snapshot: TagRow', () => {
  it('renders a tag with name, slug and post count', () => {
    const tag = makeAdminTag({ name: 'React', slug: 'react', postCount: 8 })
    const html = stableHtml(
      renderInRouter(<TagRow tag={tag} disabled={false} onEdit={() => undefined} onDelete={() => undefined} />),
    )
    expect(html).toContain('React')
    expect(html).toContain('react')
    expect(html).toContain('8 篇')
    expect(html).toContain('/admin/posts?tag=React')
  })

  it('renders a disabled tag row', () => {
    const tag = makeAdminTag({ name: 'TypeScript', slug: 'typescript', postCount: 0 })
    const html = stableHtml(
      renderInRouter(<TagRow tag={tag} disabled={true} onEdit={() => undefined} onDelete={() => undefined} />),
    )
    expect(html).toContain('TypeScript')
    expect(html).toContain('disabled=""')
  })
})

describe('snapshot: TagsSkeleton', () => {
  it('renders placeholder rows', () => {
    const html = stableHtml(renderToHtml(<TagsSkeleton />))
    expect(html).toContain('skeleton')
  })
})

describe('snapshot: EditTagDialog', () => {
  it('renders nothing when closed', () => {
    const html = stableHtml(
      renderToHtml(<EditTagDialog tag={undefined} onClose={() => undefined} onSaved={() => undefined} />),
    )
    expect(html).toBe('')
  })

  it('renders the new-tag form when opened for creation', () => {
    function Wrapper() {
      const [target, setTarget] = useState<null | undefined>(undefined)
      if (target === undefined) {
        setTarget(null)
      }
      return <EditTagDialog tag={target} onClose={() => undefined} onSaved={() => undefined} />
    }
    const html = stableHtml(renderToHtml(<Wrapper />))
    expect(html).toContain('新增标签')
    expect(html).toContain('tag-name')
    expect(html).toContain('tag-slug')
    expect(html).toContain('tag-og-image')
    expect(html).toContain('创建')
  })

  it('renders the edit form for an existing tag', () => {
    const tag = makeAdminTag({ name: 'Next.js', slug: 'nextjs', ogImage: '/images/og/nextjs.png' })
    function Wrapper() {
      const [target, setTarget] = useState<AdminTagDto | undefined>(undefined)
      if (target === undefined) {
        setTarget(tag)
      }
      return <EditTagDialog tag={target} onClose={() => undefined} onSaved={() => undefined} />
    }
    const html = stableHtml(renderToHtml(<Wrapper />))
    expect(html).toContain('编辑标签')
    expect(html).toContain('tag-name')
    expect(html).toContain('tag-og-image')
    expect(html).toContain('保存')
  })
})
