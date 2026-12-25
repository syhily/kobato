import type { CommentReq } from '@kobato/api/contracts/public/comments'

import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { idFromString } from '@kobato/api/floor/utils/id'
import { commentsContract } from '@kobato/api/rpc/public/comments'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import { verifyCommentAccess } from '@kobato/server/domains/engagement/comments/access'
import { previewCommentContent } from '@kobato/server/domains/engagement/comments/canonicalize'
import {
  parseCommentTokensCookie,
  serializeCommentTokensCookie,
} from '@kobato/server/domains/engagement/comments/comment-token'
import { applyOwnCommentEdit } from '@kobato/server/domains/engagement/comments/moderate'
import { createComment } from '@kobato/server/domains/engagement/comments/mutate'
import { asCommentItemWire, asCommentItemsWire } from '@kobato/server/domains/engagement/comments/projection'
import { loadComments, parseComments, listCommentsByIds } from '@kobato/server/domains/engagement/comments/public-query'
import {
  appendCommentToken,
  issueCommentToken,
  cleanupExpiredTokens,
  revokeCommentToken,
  verifyCommentOwnership,
} from '@kobato/server/domains/engagement/comments/token-store'
import { resolveEntityTargetByKey } from '@kobato/server/domains/publishing/query'
import {
  commentPostRateLimit,
  commentTokenCookie,
  implementForAccess,
  rateLimitByIp,
  resourceRateLimit,
} from '@kobato/server/http/orpc-base'
import { requireEmailEnv } from '@kobato/server/infra/email/env'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'

const impl = implementForAccess(commentsContract, 'public')

const replyImpl = impl.use(commentPostRateLimit)

const replyComment = replyImpl.replyComment.handler(async ({ input, context }) => {
  const { requestFacts, clientAddress, session, responseHeaders } = context
  const isAdmin = context.viewer?.role === 'admin'
  if (!isAdmin) {
    const byEmail = await context.rateLimits.tryCommentPostByEmail(input.email)
    if (byEmail.exceeded) {
      throw new DomainError('TOO_MANY_REQUESTS', descriptorFor('error.api.rateLimited'))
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
  const comment = await createComment(
    context.db,
    commentPayload,
    requestFacts,
    clientAddress,
    session,
    context.settings,
    context.runtime.mail.resolveTransport,
  )
  recordAuditEventFromContext(context, {
    action: 'comment_created',
    resourceType: 'comment',
    resourceId: String(comment.id),
    details: { pageKey: input.page_key, isAdmin, isPending: !isAdmin && comment.isPending === true },
  })
  if (!isAdmin) {
    try {
      const ttl = requireBlogSettingsSection('comments', context.settings).comments.tokenTtlSeconds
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
  const target = await resolveEntityTargetByKey(context.db, input.page_key)
  const comments = await loadComments(context.db, context.session, target, input.offset, { settings: context.settings })
  if (comments === null) {
    throw new DomainError('BAD_GATEWAY', descriptorFor('comments.error.serverUnavailable'))
  }
  const items = await parseComments(comments.comments)
  const next =
    requireBlogSettingsSection('comments', context.settings).comments.size + input.offset < comments.roots_count
  return { comments: asCommentItemsWire(items), next }
})

const edit = impl
  .use(resourceRateLimit)
  .edit.use(commentTokenCookie)
  .handler(async ({ input, context }) => {
    const sessionUser = context.viewer ?? undefined
    const { ok, cleaned } = await verifyCommentAccess(context.db, context.commentTokens.cookie, input.rid, sessionUser)
    if (!ok) {
      throw new DomainError('FORBIDDEN', descriptorFor('comments.error.editForbidden'))
    }
    context.commentTokens.refreshed = cleaned
    const updated = await applyOwnCommentEdit(
      context.db,
      idFromString(input.rid),
      input.body,
      requireEmailEnv(context.settings, context.runtime.mail.resolveTransport),
    )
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
  edit,
  preview,
  revokeToken,
  myComments,
})
