import type { CommentReq } from '@kobato/api/contracts/public/comments'

import { idFromString } from '@kobato/api/floor/utils/id'
import { commentsContract } from '@kobato/api/rpc/public/comments'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/services/record'
import { asCommentItemWire, asCommentItemsWire } from '@kobato/server/domains/comments/projection'
import { verifyCommentAccess } from '@kobato/server/domains/comments/services/access'
import { previewCommentContent } from '@kobato/server/domains/comments/services/canonicalize'
import {
  parseCommentTokensCookie,
  serializeCommentTokensCookie,
} from '@kobato/server/domains/comments/services/comment-token'
import {
  applyOwnCommentEdit,
  cancelOwnCommentDeletion,
  editOwnComment,
  requestOwnCommentDeletion,
} from '@kobato/server/domains/comments/services/moderate'
import { createComment } from '@kobato/server/domains/comments/services/mutate'
import {
  loadCommentMarkdown,
  loadComments,
  parseComments,
  listCommentsByIds,
} from '@kobato/server/domains/comments/services/public-query'
import { resolveMetricTarget } from '@kobato/server/domains/comments/services/shared'
import {
  appendCommentToken,
  issueCommentToken,
  cleanupExpiredTokens,
  revokeCommentToken,
  verifyCommentOwnership,
} from '@kobato/server/domains/comments/services/token-store'
import { requireSettingsSection } from '@kobato/server/floor/settings/snapshot'
import {
  implementPublic,
  implementAuthed,
  commentPostRateLimit,
  commentTokenCookie,
  localizedOrpcError,
  rateLimitByIp,
  resourceRateLimit,
} from '@kobato/server/http/orpc-base'
import { getLogger } from '@kobato/server/infra/logger'
import { tryCommentPostRateLimitByEmail } from '@kobato/server/infra/rate-limit'

const impl = implementPublic(commentsContract)
const authedImpl = implementAuthed(commentsContract)

const replyImpl = impl.use(commentPostRateLimit)

const replyComment = replyImpl.replyComment.handler(async ({ input, context }) => {
  const { requestFacts, clientAddress, session, responseHeaders } = context
  const isAdmin = context.viewer?.role === 'admin'
  if (!isAdmin) {
    const byEmail = await tryCommentPostRateLimitByEmail(input.email)
    if (byEmail.exceeded) {
      throw localizedOrpcError(context, 'TOO_MANY_REQUESTS', 'error.api.rateLimited')
    }
  }
  const commentPayload: CommentReq = {
    page_key: input.page_key,
    name: input.name,
    email: input.email,
    link: input.link,
    body: input.body,
    rid: input.rid,
  }
  const comment = await createComment(context.db, commentPayload, requestFacts, clientAddress, session)
  recordAuditEventFromContext(context, {
    action: 'comment_created',
    resourceType: 'comment',
    resourceId: String(comment.id),
    details: { pageKey: input.page_key, isAdmin, isPending: !isAdmin && comment.isPending === true },
  })
  if (!isAdmin) {
    try {
      const ttl = requireSettingsSection('comments').comments.tokenTtlSeconds
      const token = await issueCommentToken(context.db, comment.id, comment.userId, input.page_key, ttl)
      const existing = parseCommentTokensCookie(requestFacts.cookie)
      const next = appendCommentToken(existing, input.page_key, token, ttl)
      responseHeaders.append('Set-Cookie', serializeCommentTokensCookie(next))
    } catch (err) {
      getLogger('comments.token').warn('comment token issuance failed', {
        commentId: comment.id,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }
  return { comment: asCommentItemWire(comment) }
})

const loadCommentsHandler = impl.loadComments.handler(async ({ input, context }) => {
  const target = await resolveMetricTarget(context.db, input.page_key)
  const comments = await loadComments(context.db, context.session, target, input.offset)
  if (comments === null) {
    throw localizedOrpcError(context, 'BAD_GATEWAY', 'comments.error.serverUnavailable')
  }
  const items = await parseComments(comments.comments)
  const next = requireSettingsSection('comments').comments.size + input.offset < comments.roots_count
  return { comments: asCommentItemsWire(items), next }
})

const getRaw = impl.getRaw.use(commentTokenCookie).handler(async ({ input, context }) => {
  const sessionUser = context.viewer ?? undefined
  const { ok, cleaned } = await verifyCommentAccess(context.db, context.commentTokens.cookie, input.rid, sessionUser)
  if (!ok) {
    throw localizedOrpcError(context, 'FORBIDDEN', 'comments.error.viewForbidden')
  }
  context.commentTokens.refreshed = cleaned
  const body = await loadCommentMarkdown(context.db, idFromString(input.rid))
  if (body === null) {
    throw localizedOrpcError(context, 'NOT_FOUND', 'comments.error.notFound')
  }
  return { body }
})

const edit = impl
  .use(resourceRateLimit)
  .edit.use(commentTokenCookie)
  .handler(async ({ input, context }) => {
    const sessionUser = context.viewer ?? undefined
    const { ok, cleaned } = await verifyCommentAccess(context.db, context.commentTokens.cookie, input.rid, sessionUser)
    if (!ok) {
      throw localizedOrpcError(context, 'FORBIDDEN', 'comments.error.editForbidden')
    }
    context.commentTokens.refreshed = cleaned
    const updated = await applyOwnCommentEdit(context.db, input.rid, input.body)
    recordAuditEventFromContext(context, {
      action: 'comment_own_updated',
      resourceType: 'comment',
      resourceId: input.rid,
    })
    return { comment: asCommentItemWire(updated) }
  })

const preview = impl.preview.use(rateLimitByIp('comment-preview', 'resource')).handler(async ({ input }) => {
  const content = await previewCommentContent(input.body)
  return { content }
})

const updateOwn = authedImpl.updateOwn.handler(async ({ input, context }) => {
  const commentId = input.commentId ? idFromString(input.commentId) : 0
  if (commentId === 0) {
    throw localizedOrpcError(context, 'BAD_REQUEST', 'comments.error.commentIdRequired')
  }
  const updated = await editOwnComment(context.db, input.commentId, input.body, context.viewer, context)
  return { comment: asCommentItemWire(updated) }
})

const requestDeleteOwn = authedImpl.requestDeleteOwn.handler(async ({ input, context }) => {
  const updated = await requestOwnCommentDeletion(context.db, input.commentId, context.viewer, context)
  return { comment: asCommentItemWire(updated) }
})

const cancelDeleteOwn = authedImpl.cancelDeleteOwn.handler(async ({ input, context }) => {
  const updated = await cancelOwnCommentDeletion(context.db, input.commentId, context.viewer, context)
  return { comment: asCommentItemWire(updated) }
})

const revokeToken = impl.revokeToken.use(commentTokenCookie).handler(async ({ input, context }) => {
  const { cleaned, token: targetToken } = await verifyCommentOwnership(
    context.db,
    context.commentTokens.cookie,
    input.rid,
  )
  if (targetToken !== null) {
    await revokeCommentToken(context.db, targetToken)
  }
  const next: typeof cleaned = {}
  for (const [pageKey, entries] of Object.entries(cleaned)) {
    const filtered = entries.filter((e) => e.token !== targetToken)
    if (filtered.length > 0) {
      next[pageKey] = filtered
    }
  }
  context.commentTokens.refreshed = next
  return { success: true }
})

const myComments = impl.myComments.use(commentTokenCookie).handler(async ({ input, context }) => {
  const { cleaned, validEntries } = await cleanupExpiredTokens(context.db, context.commentTokens.cookie)
  const commentIds: number[] = []
  for (const entry of validEntries) {
    if (entry.payload.pageKey === input.page_key) {
      commentIds.push(idFromString(entry.payload.commentId))
    }
  }
  const comments = await listCommentsByIds(context.db, commentIds)
  const expiresAt: Record<string, number> = {}
  for (const entry of validEntries) {
    expiresAt[entry.payload.commentId] = entry.expiresAt
  }
  context.commentTokens.refreshed = cleaned
  return { comments: asCommentItemsWire(comments), expiresAt }
})

export const publicCommentsRouter = impl.router({
  replyComment,
  loadComments: loadCommentsHandler,
  getRaw,
  edit,
  preview,
  updateOwn,
  requestDeleteOwn,
  cancelDeleteOwn,
  revokeToken,
  myComments,
})
