import type { HandlerContext } from '@kobato/server/http/request-context'

import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { idFromString } from '@kobato/api/floor/utils/id'
import { adminCommentsContract } from '@kobato/api/rpc/admin/comments'
import {
  countAdminPendingDashboard,
  searchCommentAuthors,
  searchPages,
} from '@kobato/db/sqlite/operations/engagement/comment-admin'
import { deleteCommentById } from '@kobato/db/sqlite/operations/engagement/comment-mutate'
import { loadAdminPendingDashboard, loadAllComments } from '@kobato/server/domains/engagement/comments/admin-query'
import { probeAvatarMirrors } from '@kobato/server/domains/engagement/comments/avatar'
import {
  approveComment,
  resolveCommentDeleteRequest,
  updateComment,
} from '@kobato/server/domains/engagement/comments/moderate'
import { asAdminCommentsWire, asCommentItemWire } from '@kobato/server/domains/engagement/comments/projection'
import { loadCommentMarkdown } from '@kobato/server/domains/engagement/comments/public-query'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

const impl = implementForAccess(adminCommentsContract, 'admin')

const approve = impl.approve.handler(async ({ input, context }) => {
  await approveComment(context.db, idFromString(input.commentId), siteIdentityOf(context))
})

const deleteOne = impl.delete.handler(async ({ input, context }) => {
  await deleteCommentById(context.db, idFromString(input.commentId))
})

const editOne = impl.edit.handler(async ({ input, context }) => {
  const updated = await updateComment(context.db, idFromString(input.commentId), input.body)
  if (!updated) {
    throw new DomainError('NOT_FOUND', descriptorFor('comments.error.updateFailed'))
  }
  return { comment: asCommentItemWire(updated) }
})

const getRaw = impl.getRaw.handler(async ({ input, context }) => {
  const body = await loadCommentMarkdown(context.db, idFromString(input.rid))
  if (body === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('comments.error.notFound'))
  }
  return { body }
})

const loadAll = impl.loadAll.handler(async ({ input, context }) => {
  const result = await loadAllComments(context.db, {
    offset: input.offset,
    limit: input.limit,
    filterPublicId: input.pageKey,
    filterUserId: input.userId ? idFromString(input.userId) : undefined,
    status: input.status,
    filterQ: input.q,
    filterMatch: input.match,
    filterCreatedAfter: input.createdAfter ? new Date(input.createdAfter) : undefined,
    filterCreatedBefore: input.createdBefore ? new Date(input.createdBefore) : undefined,
  })
  return {
    comments: asAdminCommentsWire(result.comments),
    total: result.total,
    hasMore: result.hasMore,
    statusCounts: result.statusCounts,
  }
})

const searchPagesProc = impl.searchPages.handler(async ({ input, context }) => {
  const keys = input.key ? [input.key] : undefined
  const pages = await searchPages(context.db, input.q, input.limit, keys)
  return { pages }
})

const searchAuthorsProc = impl.searchAuthors.handler(async ({ input, context }) => {
  const ids = input.ids
    ?.split(',')
    .map((value) => value.trim())
    .flatMap((value) => {
      try {
        return value ? [idFromString(value)] : []
      } catch {
        return []
      }
    })
  const authors = await searchCommentAuthors(context.db, input.q, input.limit, ids?.length ? ids : undefined)
  return { authors: authors.map((author) => ({ id: String(author.id), name: author.name })) }
})

const approveCommentDeletion = impl.approveCommentDeletion.handler(async ({ input, context }) => {
  await resolveCommentDeleteRequest(context.db, idFromString(input.commentId), input.approve)
  return { success: true }
})

const listPendingDashboard = impl.listPendingDashboard.handler(async ({ input, context }) => {
  return loadAdminPendingDashboard(context.db, input.kind, input.offset ?? 0, input.limit ?? 20)
})

const pendingCount = impl.pendingCount.handler(async ({ context }) => {
  const counts = await countAdminPendingDashboard(context.db)
  return { all: counts.all }
})

const probeAvatarMirrorsProc = impl.probeAvatarMirrors.handler(async () => {
  return { results: await probeAvatarMirrors() }
})

export const adminCommentsRouter = impl.router({
  approve,
  delete: deleteOne,
  edit: editOne,
  loadAll,
  searchPages: searchPagesProc,
  searchAuthors: searchAuthorsProc,
  approveCommentDeletion,
  listPendingDashboard,
  pendingCount,
  probeAvatarMirrors: probeAvatarMirrorsProc,
  getRaw,
})

function siteIdentityOf(context: HandlerContext) {
  return requireBlogSettingsSection('siteIdentity', context.settings)
}
