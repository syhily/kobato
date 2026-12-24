import type { SiteIdentitySettings } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { AuditContext } from '@kobato/server/domains/audit/types'
import type { Actor } from '@kobato/server/domains/identity/service'

import { idFromString } from '@kobato/api/floor/utils/id'
import { countApprovedRepliesOfComment, findCommentWithUserById } from '@kobato/db/sqlite/operations/engagement/comment'
import { findCommentWithUserAndTarget } from '@kobato/db/sqlite/operations/engagement/comment-admin'
import {
  approveCommentById,
  requestDeleteComment,
  softDeleteCommentById,
  updateCommentBodyAndContent,
  updateOwnCommentBody,
  updateOwnCommentBodyAndPending,
  adminClearDeleteRequest,
  clearDeleteRequest,
  bulkApprovePendingByUser,
  bulkSoftDeleteCommentsByUser,
} from '@kobato/db/sqlite/operations/engagement/comment-mutate'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import { withCommentBadgeTextColor } from '@kobato/server/domains/engagement/comments/badge'
import { canonicalizeCommentBody } from '@kobato/server/domains/engagement/comments/canonicalize'
import { sendApprovedComment, sendNewComment } from '@kobato/server/domains/engagement/comments/email'
import { decideOwnEdit } from '@kobato/server/domains/engagement/comments/policy'
import { isCommentOwner } from '@kobato/server/domains/identity/service'
import { toEntityTarget } from '@kobato/server/domains/publishing/query'
import { fireAndForgetNotify } from '@kobato/server/infra/email/admin-notification'
import { descriptorFor, DomainError } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'

const adminLog = getLogger('comments.admin')

export async function resolveCommentDeleteRequest(
  db: Database,
  rid: string,
  approve: boolean,
  audit: AuditContext,
): Promise<void> {
  const id = idFromString(rid)
  const existing = await findCommentWithUserById(db, id)
  if (existing === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('comments.error.notFound'))
  }
  if (existing.deleteRequestedAt === null) {
    throw new DomainError('CONFLICT', descriptorFor('comments.error.noPendingDelete'))
  }
  if (approve) {
    await softDeleteCommentById(db, id)
    recordAuditEventFromContext(audit, {
      action: 'comment_delete_request_approved',
      resourceType: 'comment',
      resourceId: rid,
    })
  } else {
    await adminClearDeleteRequest(db, id)
    recordAuditEventFromContext(audit, {
      action: 'comment_delete_request_rejected',
      resourceType: 'comment',
      resourceId: rid,
    })
  }
}

export async function approveComment(db: Database, rid: string, siteIdentity: SiteIdentitySettings) {
  const id = idFromString(rid)
  await approveCommentById(db, id)
  const c = await findCommentWithUserAndTarget(db, id)
  if (c) {
    const target = toEntityTarget(c.comment.type, c.comment.ownerId)
    if (target) {
      void sendApprovedComment(db, c.comment, c.user, target, siteIdentity).catch((error) => {
        adminLog.error('failed to send approved comment email', { error })
      })
    }
  }
}

export async function updateComment(db: Database, rid: string, newBody: string) {
  const id = idFromString(rid)
  const { body, content } = await canonicalizeCommentBody(newBody)
  await updateCommentBodyAndContent(db, id, body, content)

  const r = await findCommentWithUserById(db, id)
  if (r === null) {
    return null
  }

  return withCommentBadgeTextColor(r)
}

export async function updateOwnComment(db: Database, rid: string, newBody: string, siteIdentity: SiteIdentitySettings) {
  const id = idFromString(rid)
  const existing = await findCommentWithUserById(db, id)
  if (existing === null) {
    return null
  }
  const { body, content } = await canonicalizeCommentBody(newBody)
  const decision = decideOwnEdit(existing, Date.now())

  const graceUpdatedAt = existing.updatedAt ?? existing.createAt
  const affected =
    decision === 'silent-edit'
      ? await updateOwnCommentBody(db, id, body, content, graceUpdatedAt)
      : await updateOwnCommentBodyAndPending(db, id, body, content, graceUpdatedAt)
  if (affected === 0) {
    throw new DomainError('CONFLICT', descriptorFor('comments.error.modified'))
  }

  const r = await findCommentWithUserById(db, id)
  if (r === null) {
    return null
  }

  if (decision === 're-pend') {
    if (r.type !== null && r.ownerId !== null) {
      const target = { type: r.type, ownerId: r.ownerId }
      fireAndForgetNotify(sendNewComment(db, r, target, siteIdentity), adminLog, 'new comment (own edit)')
    } else {
      adminLog.warn('skipping new-comment email after own edit: missing target', { commentId: id })
    }
  }

  return withCommentBadgeTextColor(r)
}

export async function applyOwnCommentEdit(
  db: Database,
  rid: string,
  newBody: string,
  siteIdentity: SiteIdentitySettings,
) {
  const id = idFromString(rid)
  const existing = await findCommentWithUserById(db, id)
  if (existing === null) {
    throw new DomainError('NOT_FOUND')
  }
  if (existing.deleteRequestedAt !== null) {
    throw new DomainError('CONFLICT', descriptorFor('comments.error.deleteRequested'))
  }
  const replyCount = await countApprovedRepliesOfComment(db, id)
  if (replyCount > 0) {
    throw new DomainError('CONFLICT', descriptorFor('comments.error.hasReplies'))
  }
  const updated = await updateOwnComment(db, rid, newBody, siteIdentity)
  if (updated === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('comments.error.updateFailed'))
  }
  return updated
}

export async function editOwnComment(
  db: Database,
  rid: string,
  newBody: string,
  actor: Actor,
  audit: AuditContext,
  siteIdentity: SiteIdentitySettings,
) {
  const existing = await findCommentWithUserById(db, idFromString(rid))
  if (existing === null || !isCommentOwner(actor, existing)) {
    throw new DomainError('NOT_FOUND')
  }
  const updated = await applyOwnCommentEdit(db, rid, newBody, siteIdentity)
  recordAuditEventFromContext(audit, {
    action: 'comment_own_updated',
    resourceType: 'comment',
    resourceId: rid,
  })
  return updated
}

export async function requestOwnCommentDeletion(db: Database, rid: string, actor: Actor, audit: AuditContext) {
  const id = idFromString(rid)
  const existing = await findCommentWithUserById(db, id)
  if (existing === null || !isCommentOwner(actor, existing)) {
    throw new DomainError('NOT_FOUND')
  }
  if (existing.deleteRequestedAt !== null) {
    return existing
  }
  await requestDeleteComment(db, id, actor.id)
  recordAuditEventFromContext(audit, {
    action: 'comment_delete_requested',
    resourceType: 'comment',
    resourceId: rid,
  })
  const updated = await findCommentWithUserById(db, id)
  if (updated === null) {
    throw new DomainError('NOT_FOUND')
  }
  return updated
}

export async function cancelOwnCommentDeletion(db: Database, rid: string, actor: Actor, audit: AuditContext) {
  const id = idFromString(rid)
  const existing = await findCommentWithUserById(db, id)
  if (existing === null || !isCommentOwner(actor, existing)) {
    throw new DomainError('NOT_FOUND')
  }
  const ok = await clearDeleteRequest(db, id, actor.id)
  if (!ok) {
    throw new DomainError('CONFLICT', descriptorFor('comments.error.withdrawFailed'))
  }
  recordAuditEventFromContext(audit, {
    action: 'comment_delete_request_cancelled',
    resourceType: 'comment',
    resourceId: rid,
  })
  const updated = await findCommentWithUserById(db, id)
  if (updated === null) {
    throw new DomainError('NOT_FOUND')
  }
  return updated
}

export async function bulkApproveCommentsByUser(db: Database, userId: number): Promise<{ approved: number }> {
  const approved = await bulkApprovePendingByUser(db, userId)
  return { approved }
}

export async function bulkDeleteCommentsByUser(db: Database, userId: number): Promise<{ deleted: number }> {
  const deleted = await bulkSoftDeleteCommentsByUser(db, userId)
  return { deleted }
}
