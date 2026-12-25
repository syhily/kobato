import type { AdminCommentWire as AdminComment } from '@kobato/api/contracts/admin/comments'
import type { ReactNode } from 'react'

import { makeAdminComment, makeCommentBody } from '@kobato/api/tests/utils/catalog'
import { tZhCN } from '@kobato/api/tests/utils/i18n'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@tests/utils/hook'
import { describe, expect, it } from 'vitest'

import { buildCommentFilterCodec } from '@/ui/comments/filter-fields'
import {
  approveCommentInPages,
  clearDeleteRequestInPages,
  removeCommentFromPages,
  updateCommentBodyInPages,
  useCommentsController,
  type AdminCommentsData,
  type AdminCommentsPage,
} from '@/ui/comments/use-comments-controller'
import { type SingleDateFilterValue } from '@/ui/design/components/filter-bar/date-filter'
import {
  isTextFilterOperator,
  parseTextFilter,
  textFilterLabel as textFilterLabelBase,
  type TextFilterValue,
} from '@/ui/design/components/filter-bar/text-filter'
import { useListPage } from '@/ui/design/lib/use-list-page'

const commentFilterCodec = buildCommentFilterCodec(tZhCN)
const textFilterLabel = (value: Parameters<typeof textFilterLabelBase>[0]) => textFilterLabelBase(value, tZhCN)

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  return Object.assign(
    function Wrapper({ children }: { children: ReactNode }) {
      return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    },
    { queryClient },
  )
}

const intents = { edit: () => undefined, reply: () => undefined, editUser: () => undefined }

function makePage(comments: AdminComment[], overrides: Partial<AdminCommentsPage> = {}): AdminCommentsPage {
  return {
    comments,
    total: comments.length,
    hasMore: false,
    statusCounts: { all: comments.length, pending: 0, approved: comments.length, deleteRequested: 0 },
    ...overrides,
  }
}

function makeData(...pages: AdminCommentsPage[]): AdminCommentsData {
  return { pages, pageParams: pages.map((_, index) => index * 10) }
}

describe('ui/admin/comments/useCommentsController helpers', () => {
  it('validates text operators', () => {
    expect(isTextFilterOperator('contains')).toBe(true)
    expect(isTextFilterOperator('does-not-contain')).toBe(true)
    expect(isTextFilterOperator('starts-with')).toBe(false)
  })

  it('parses a text filter', () => {
    const value: TextFilterValue = { op: 'contains', value: 'hello' }
    expect(parseTextFilter(JSON.stringify(value))).toEqual(value)
  })

  it('rejects malformed text filters', () => {
    expect(parseTextFilter(undefined)).toBeNull()
    expect(parseTextFilter('{"op":"bad","value":"x"}')).toBeNull()
  })

  it('labels a text filter', () => {
    expect(textFilterLabel({ op: 'contains', value: 'hello world' })).toBe('包含「hello wo…」')
    expect(textFilterLabel({ op: 'does-not-contain', value: 'x' })).toBe('不包含「x」')
    expect(textFilterLabel({ op: 'contains', value: '   ' })).toBe('包含')
  })
})

describe('ui/admin/comments/useCommentsController page patches', () => {
  it('removes a comment across pages and updates counts, leaving total untouched', () => {
    const pending = makeAdminComment({ isPending: true })
    const approved = makeAdminComment()
    const requested = makeAdminComment({ deleteRequestedAt: '2024-01-02T00:00:00.000Z' })
    const data = makeData(
      makePage([pending, approved], {
        total: 3,
        statusCounts: { all: 3, pending: 1, approved: 1, deleteRequested: 1 },
      }),
      makePage([requested], {
        total: 3,
        statusCounts: { all: 3, pending: 1, approved: 1, deleteRequested: 1 },
      }),
    )

    const afterPending = removeCommentFromPages(data, pending.id)
    expect(afterPending.pages[0].comments).toEqual([approved])
    expect(afterPending.pages[0].statusCounts).toEqual({ all: 2, pending: 0, approved: 1, deleteRequested: 1 })
    expect(afterPending.pages[0].total).toBe(3)

    const afterRequested = removeCommentFromPages(data, requested.id)
    expect(afterRequested.pages[1].comments).toEqual([])
    expect(afterRequested.pages[1].statusCounts).toEqual({ all: 2, pending: 1, approved: 1, deleteRequested: 0 })
  })

  it('approves a pending comment and moves the count to approved', () => {
    const comment = makeAdminComment({ isPending: true })
    const data = makeData(
      makePage([comment], {
        total: 1,
        statusCounts: { all: 1, pending: 1, approved: 0, deleteRequested: 0 },
      }),
    )
    const next = approveCommentInPages(data, comment.id)
    expect(next.pages[0].comments[0].isPending).toBe(false)
    expect(next.pages[0].statusCounts).toEqual({ all: 1, pending: 0, approved: 1, deleteRequested: 0 })
  })

  it('updates comment content', () => {
    const comment = makeAdminComment()
    const newBody = makeCommentBody('Updated body')
    const data = makeData(makePage([comment]))
    const next = updateCommentBodyInPages(data, comment.id, newBody, '<p>Updated body</p>')
    expect(next.pages[0].comments[0].body).toEqual(newBody)
    expect(next.pages[0].comments[0].content).toBe('<p>Updated body</p>')
  })

  it('clears a delete request and moves the count to pending/approved', () => {
    const pending = makeAdminComment({ isPending: true, deleteRequestedAt: '2024-01-02T00:00:00.000Z' })
    const approved = makeAdminComment({ deleteRequestedAt: '2024-01-02T00:00:00.000Z' })
    const data = makeData(
      makePage([pending, approved], {
        total: 2,
        statusCounts: { all: 2, pending: 1, approved: 0, deleteRequested: 1 },
      }),
    )

    const afterPending = clearDeleteRequestInPages(data, pending.id, true)
    expect(afterPending.pages[0].comments[0].deleteRequestedAt).toBeNull()
    expect(afterPending.pages[0].statusCounts).toEqual({ all: 2, pending: 2, approved: 0, deleteRequested: 0 })

    const afterApproved = clearDeleteRequestInPages(data, approved.id, false)
    expect(afterApproved.pages[0].comments[1].deleteRequestedAt).toBeNull()
    expect(afterApproved.pages[0].statusCounts).toEqual({ all: 2, pending: 1, approved: 1, deleteRequested: 0 })
  })
})

describe('comment page patches — idempotency and missing-row guards', () => {
  it('leaves data and counts untouched when removing a comment that is not in the cached pages', () => {
    const data = makeData(
      makePage([makeAdminComment({ id: '1', isPending: true })], {
        statusCounts: { all: 1, pending: 1, approved: 0, deleteRequested: 0 },
      }),
    )
    expect(removeCommentFromPages(data, 'missing-id')).toBe(data)
  })

  it('does not double-count approvals when the comment is already approved', () => {
    const approved = makeAdminComment({ isPending: false })
    const data = makeData(
      makePage([approved], {
        statusCounts: { all: 1, pending: 0, approved: 1, deleteRequested: 0 },
      }),
    )
    expect(approveCommentInPages(data, approved.id)).toBe(data)
  })

  it('moves a pending comment with deleteRequested out of deleteRequested and keeps approved consistent', () => {
    const requested = makeAdminComment({ isPending: true, deleteRequestedAt: '2024-01-02T00:00:00.000Z' })
    const data = makeData(
      makePage([requested], {
        statusCounts: { all: 1, pending: 0, approved: 0, deleteRequested: 1 },
      }),
    )
    const next = approveCommentInPages(data, requested.id)
    expect(next.pages[0].statusCounts).toEqual({ all: 1, pending: 0, approved: 0, deleteRequested: 1 })
  })

  it('ignores clearing a delete request that is already null', () => {
    const plain = makeAdminComment({ isPending: false, deleteRequestedAt: null })
    const data = makeData(
      makePage([plain], {
        statusCounts: { all: 1, pending: 0, approved: 1, deleteRequested: 0 },
      }),
    )
    expect(clearDeleteRequestInPages(data, plain.id, false)).toEqual(data)
  })
})

describe('ui/admin/comments/useCommentsController hook', () => {
  function useCommentsPage() {
    return useListPage({
      codec: commentFilterCodec,
      source: {
        namespace: orpcQuery.admin.comments.loadAll,
        pageSize: 10,
        buildInput: (offset, query) => ({ offset, limit: 10, ...query }),
        selectRows: (page) => page.comments,
        noun: 'admin.list.noun.comments',
      },
    })
  }
  type Page = ReturnType<typeof useCommentsPage>
  type Controller = ReturnType<typeof useCommentsController>

  function renderController(
    initialPath: string,
    options: { actions?: Array<(r: { page: Page; controller: Controller }) => void> } = {},
  ) {
    return renderHook(
      () => {
        const page = useCommentsPage()
        const controller = useCommentsController({
          list: page.list,
          dispatch: page.pills.dispatch,
          intents,
        })
        return { page, controller }
      },
      { wrapper: makeWrapper(), actions: options.actions, initialPath },
    )
  }

  it('starts with the provided filters and an empty pending list', () => {
    const { page, controller } = renderController('/comments?status=pending')
    expect(page.pills.filters).toEqual([{ field: 'status', value: 'pending', label: '待审核' }])
    expect(page.query.status).toBe('pending')
    expect(controller.comments).toEqual([])
    expect(controller.total).toBe(0)
    expect(controller.statusCounts).toEqual({ all: 0, pending: 0, approved: 0, deleteRequested: 0 })
    expect(controller.hasMore).toBe(false)
    expect(controller.isLoading).toBe(true)
  })

  it('derives the page and author query input from the pills', () => {
    const { page } = renderController('/comments?pageKey=page-1&userId=user-42')
    expect(page.query).toEqual({ pageKey: 'page-1', userId: 'user-42' })
  })

  it('parses text and date filters through the typed accessors', () => {
    const text: TextFilterValue = { op: 'contains', value: 'hello' }
    const date: SingleDateFilterValue = { date: '2024-03-15', op: 'is-greater' }
    const { page } = renderController('/comments?q=hello&date=2024-03-15&dateOp=is-greater')
    expect(page.pills.text('text')).toEqual(text)
    expect(page.pills.dateSingle('date')).toEqual(date)
    const expectedEnd = new Date('2024-03-15')
    expectedEnd.setHours(23, 59, 59, 999)
    expect(page.query.createdAfter).toBe(expectedEnd.toISOString())
  })

  it('adds and replaces filters', () => {
    const { page } = renderController('/comments', {
      actions: [
        (r) => r.page.pills.dispatch({ type: 'addFilter', field: 'status', value: 'pending', label: '待审' }),
        (r) => r.page.pills.dispatch({ type: 'addFilter', field: 'author', value: 'user-1', label: 'Author' }),
        (r) => r.page.pills.dispatch({ type: 'addFilter', field: 'status', value: 'approved', label: '已通过' }),
      ],
    })
    expect(page.pills.filters).toHaveLength(2)
    expect(page.query.status).toBe('approved')
  })

  it('invalidateList invalidates the cached loadAll pages for the active filter input', () => {
    const wrapper = makeWrapper()
    const listKey = orpcQuery.admin.comments.loadAll.infiniteOptions({
      input: (pageParam: number) => ({ offset: pageParam, limit: 10 }),
      initialPageParam: 0,
      getNextPageParam: () => undefined,
    }).queryKey
    wrapper.queryClient.setQueryData(listKey, makeData(makePage([])))
    const controller = renderHook(
      () => {
        const page = useCommentsPage()
        return useCommentsController({
          list: page.list,
          dispatch: page.pills.dispatch,
          intents,
        })
      },
      { wrapper },
    )

    controller.invalidateList()

    expect(wrapper.queryClient.getQueryState(listKey)?.isInvalidated).toBe(true)
  })
})
