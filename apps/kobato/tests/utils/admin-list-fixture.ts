import type { AdminCommentWire } from '@kobato/api/contracts/admin/comments'

import type { AdminInfiniteListBodyList } from '@/ui/design/components/list/AdminInfiniteListBody'

export function makeList<Row>(overrides: Partial<AdminInfiniteListBodyList<Row>> = {}): AdminInfiniteListBodyList<Row> {
  return {
    rows: [],
    isLoading: false,
    error: null,
    hasNextPage: false,
    isFetchingNextPage: false,
    sentinelRef: () => undefined,
    reset: () => undefined,
    ...overrides,
  }
}

export function makeCommentsPage(comments: AdminCommentWire[], total = comments.length, hasMore = false) {
  return {
    comments,
    total,
    hasMore,
    statusCounts: { all: total, pending: 0, approved: total, deleteRequested: 0 },
  }
}
