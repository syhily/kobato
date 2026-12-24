import type { AdminCommentWire as AdminComment, AdminCommentsLoadAllOutput } from '@kobato/api/contracts/admin/comments'

import { idStr } from '@kobato/api/floor/utils/id'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { onMutationError } from '@kobato/sdk/document/toast-api-error'
import { useMutation, type InfiniteData } from '@tanstack/react-query'
import { useCallback, useState, type Dispatch, type FragmentInstance, type RefCallback } from 'react'

import type { FilterPillsAction } from '@/ui/design/components/filter-bar/filter-pills-reducer'

import { type CommentFilterFieldKey } from '@/ui/comments/filter-fields'
import { type ConfirmState } from '@/ui/design/components/ConfirmDialog'

export interface StatusCounts {
  all: number
  pending: number
  approved: number
  deleteRequested: number
}

export type AdminCommentsPage = AdminCommentsLoadAllOutput
export type AdminCommentsData = InfiniteData<AdminCommentsPage, number>

export interface CommentList {
  rows: AdminComment[]
  total: number
  firstPage: AdminCommentsPage | undefined
  isLoading: boolean
  hasNextPage: boolean
  isFetchingNextPage: boolean
  sentinelRef: RefCallback<FragmentInstance>
  patchPages: (patch: (data: AdminCommentsData) => AdminCommentsData) => void
  invalidate: () => void
}

const ZERO_STATUS_COUNTS: StatusCounts = { all: 0, pending: 0, approved: 0, deleteRequested: 0 }

function commentBucketOf(comment: Pick<AdminComment, 'isPending' | 'deleteRequestedAt'>): keyof StatusCounts {
  if (comment.deleteRequestedAt != null) {
    return 'deleteRequested'
  }
  return comment.isPending ? 'pending' : 'approved'
}

function moveStatusCount(
  counts: StatusCounts,
  from: keyof StatusCounts | null,
  to: keyof StatusCounts | null,
): StatusCounts {
  if (from === to) {
    return counts
  }
  const next = { ...counts }
  if (from !== null) {
    next[from] = Math.max(0, next[from] - 1)
  }
  if (to !== null) {
    next[to] += 1
  }
  return next
}

export function removeCommentFromPages(data: AdminCommentsData, id: string): AdminCommentsData {
  const removed = data.pages.flatMap((page) => page.comments).find((comment) => idStr(comment.id) === id)
  if (removed === undefined) {
    return data
  }
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      comments: page.comments.filter((comment) => idStr(comment.id) !== id),
      statusCounts: {
        ...moveStatusCount(page.statusCounts, commentBucketOf(removed), null),
        all: Math.max(0, page.statusCounts.all - 1),
      },
    })),
  }
}

export function approveCommentInPages(data: AdminCommentsData, id: string): AdminCommentsData {
  let changed = false
  const pages = data.pages.map((page) => {
    let pageChanged = false
    const statusCounts = page.comments.reduce<StatusCounts>((counts, comment) => {
      if (idStr(comment.id) !== id) {
        return counts
      }
      const from = commentBucketOf(comment)
      const nextComment = { ...comment, isPending: false }
      const to = commentBucketOf(nextComment)
      if (from !== to) {
        pageChanged = true
      }
      return moveStatusCount(counts, from, to)
    }, page.statusCounts)
    if (!pageChanged) {
      return page
    }
    changed = true
    return {
      ...page,
      comments: page.comments.map((comment) => (idStr(comment.id) === id ? { ...comment, isPending: false } : comment)),
      statusCounts,
    }
  })
  return changed ? { ...data, pages } : data
}

export function updateCommentBodyInPages(
  data: AdminCommentsData,
  id: string,
  body: string,
  content: string | null,
): AdminCommentsData {
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      comments: page.comments.map((comment) => (idStr(comment.id) === id ? { ...comment, body, content } : comment)),
    })),
  }
}

export function clearDeleteRequestInPages(data: AdminCommentsData, id: string, isPending: boolean): AdminCommentsData {
  return {
    ...data,
    pages: data.pages.map((page) => {
      const hit = page.comments.find((comment) => idStr(comment.id) === id)
      if (hit?.deleteRequestedAt == null) {
        return page
      }
      return {
        ...page,
        comments: page.comments.map((comment) =>
          idStr(comment.id) === id ? { ...comment, deleteRequestedAt: null } : comment,
        ),
        statusCounts: moveStatusCount(page.statusCounts, 'deleteRequested', isPending ? 'pending' : 'approved'),
      }
    }),
  }
}

export interface CommentIntents {
  edit(comment: AdminComment): void
  reply(comment: AdminComment): void
  editUser(comment: AdminComment): void
}

export interface CommentActions extends CommentIntents {
  approve(comment: AdminComment): void
  remove(comment: AdminComment): void
  approveDeletion(comment: AdminComment): void
  rejectDeletion(comment: AdminComment): void
  filterByPage(pageKey: string, pageTitle: string): void
  filterByAuthor(userId: string, name: string): void
  isApproving(comment: AdminComment): boolean
  isRemoving(comment: AdminComment): boolean
  isResolvingDeletion(comment: AdminComment): boolean
}

export interface UseCommentsControllerOptions {
  list: CommentList
  dispatch: Dispatch<FilterPillsAction<CommentFilterFieldKey>>
  intents: CommentIntents
}

export function useCommentsController({ list, dispatch, intents }: UseCommentsControllerOptions) {
  const { t } = useI18n()

  const {
    rows: comments,
    total,
    firstPage,
    isLoading,
    hasNextPage,
    isFetchingNextPage,
    sentinelRef,
    patchPages,
    invalidate: invalidateList,
  } = list
  const statusCounts = firstPage?.statusCounts ?? ZERO_STATUS_COUNTS

  const approveComment = useCallback(
    (id: string) => patchPages((data) => approveCommentInPages(data, id)),
    [patchPages],
  )
  const removeComment = useCallback(
    (id: string) => patchPages((data) => removeCommentFromPages(data, id)),
    [patchPages],
  )
  const updateCommentBody = useCallback(
    (id: string, body: string, content: string | null) =>
      patchPages((data) => updateCommentBodyInPages(data, id, body, content)),
    [patchPages],
  )
  const clearCommentDeleteRequest = useCallback(
    (id: string, isPending: boolean) => patchPages((data) => clearDeleteRequestInPages(data, id, isPending)),
    [patchPages],
  )

  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const closeConfirm = useCallback(() => setConfirm(null), [])

  const approveMutation = useMutation({
    ...orpcQuery.admin.comments.approve.mutationOptions(),
    onSuccess: (_result, variables) => approveComment(variables.commentId),
    onError: onMutationError('admin.toast.commentApproveFailed', t),
  })
  const deleteMutation = useMutation({
    ...orpcQuery.admin.comments.delete.mutationOptions(),
    onSuccess: (_result, variables) => removeComment(variables.commentId),
    onError: onMutationError('admin.toast.commentDeleteFailed', t),
  })
  const resolveDeletionMutation = useMutation({
    ...orpcQuery.admin.comments.approveCommentDeletion.mutationOptions(),
    onError: onMutationError('admin.toast.commentDeleteRequestFailed', t),
  })

  const actions: CommentActions = {
    ...intents,
    approve: (comment) =>
      setConfirm({
        title: t('admin.comments.confirm.approveTitle'),
        description: t('admin.comments.confirm.approveBody'),
        actionLabel: t('admin.comments.row.approve'),
        destructive: false,
        onConfirm: () => approveMutation.mutate({ commentId: idStr(comment.id) }),
      }),
    remove: (comment) =>
      setConfirm({
        title: t('admin.comments.confirm.deleteTitle'),
        description: t('admin.comments.confirm.deleteBody'),
        actionLabel: t('common.action.delete'),
        destructive: true,
        onConfirm: () => deleteMutation.mutate({ commentId: idStr(comment.id) }),
      }),
    approveDeletion: (comment) =>
      setConfirm({
        title: t('admin.comments.confirm.approveDeletionTitle'),
        description: t('admin.comments.confirm.approveDeletionBody'),
        actionLabel: t('admin.comments.row.approveDeletion'),
        destructive: true,
        onConfirm: () =>
          resolveDeletionMutation.mutate(
            { commentId: idStr(comment.id), approve: true },
            { onSuccess: () => removeComment(idStr(comment.id)) },
          ),
      }),
    rejectDeletion: (comment) =>
      setConfirm({
        title: t('admin.comments.confirm.rejectDeletionTitle'),
        description: t('admin.comments.confirm.rejectDeletionBody'),
        actionLabel: t('admin.comments.row.rejectDeletion'),
        destructive: false,
        onConfirm: () =>
          resolveDeletionMutation.mutate(
            { commentId: idStr(comment.id), approve: false },
            { onSuccess: () => clearCommentDeleteRequest(idStr(comment.id), comment.isPending === true) },
          ),
      }),
    filterByPage: (pageKey, pageTitle) => {
      dispatch({ type: 'addFilter', field: 'page', value: pageKey, label: pageTitle })
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    },
    filterByAuthor: (userId, name) => {
      dispatch({ type: 'addFilter', field: 'author', value: userId, label: name })
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    },
    isApproving: (comment) => approveMutation.isPending && approveMutation.variables?.commentId === idStr(comment.id),
    isRemoving: (comment) => deleteMutation.isPending && deleteMutation.variables?.commentId === idStr(comment.id),
    isResolvingDeletion: (comment) =>
      resolveDeletionMutation.isPending && resolveDeletionMutation.variables?.commentId === idStr(comment.id),
  }

  return {
    comments,
    total,
    statusCounts,
    hasMore: hasNextPage,
    isLoading,
    isFetchingNextPage,
    sentinelRef,
    actions,
    confirm,
    closeConfirm,
    updateCommentBody,
    invalidateList,
  }
}
