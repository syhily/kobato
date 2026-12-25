import type { SiteIdentitySettings } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { Actor } from '@kobato/server/domains/identity/types'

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
import { withCommentBadgeTextColor } from '@kobato/server/domains/engagement/comments/badge'
import { canonicalizeCommentBody } from '@kobato/server/domains/engagement/comments/canonicalize'
import { sendApprovedComment, sendNewComment } from '@kobato/server/domains/engagement/comments/email'
import { decideOwnEdit } from '@kobato/server/domains/engagement/comments/policy'
import { isCommentOwner } from '@kobato/server/domains/identity/types'
import { toEntityTarget } from '@kobato/server/domains/publishing/query'
import { fireAndForgetNotify } from '@kobato/server/infra/email/admin-notification'
import { descriptorFor, DomainError } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'

const adminLog = getLogger('comments.admin')

export async function resolveCommentDeleteRequest(db: Database, commentId: number, approve: boolean): Promise<void> {
  const existing = await findCommentWithUserById(db, commentId)
  if (existing === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('comments.error.notFound'))
  }
  if (existing.deleteRequestedAt === null) {
    throw new DomainError('CONFLICT', descriptorFor('comments.error.noPendingDelete'))
  }
  if (approve) {
    await softDeleteCommentById(db, commentId)
  } else {
    await adminClearDeleteRequest(db, commentId)
  }
}

export async function approveComment(
  db: Database,
  commentId: number,
  siteIdentity: SiteIdentitySettings,
): Promise<void> {
  await approveCommentById(db, commentId)
  const c = await findCommentWithUserAndTarget(db, commentId)
  if (c) {
    const target = toEntityTarget(c.comment.type, c.comment.ownerId)
    if (target) {
      void sendApprovedComment(db, c.comment, c.user, target, siteIdentity).catch((error) => {
        adminLog.error('failed to send approved comment email', { error })
      })
    }
  }
}

export async function updateComment(db: Database, commentId: number, newBody: string) {
  const { body, content } = await canonicalizeCommentBody(newBody)
  await updateCommentBodyAndContent(db, commentId, body, content)

  const r = await findCommentWithUserById(db, commentId)
  return r === null ? null : withCommentBadgeTextColor(r)
}

async function persistOwnCommentEdit(
  db: Database,
  id: number,
  existing: NonNullable<Awaited<ReturnType<typeof findCommentWithUserById>>>,
  newBody: string,
  siteIdentity: SiteIdentitySettings,
) {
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

async function assertEditableComment(
  db: Database,
  existing: NonNullable<Awaited<ReturnType<typeof findCommentWithUserById>>>,
) {
  const id = existing.id
  if (existing.deleteRequestedAt !== null) {
    throw new DomainError('CONFLICT', descriptorFor('comments.error.deleteRequested'))
  }
  if ((await countApprovedRepliesOfComment(db, id)) > 0) {
    throw new DomainError('CONFLICT', descriptorFor('comments.error.hasReplies'))
  }
}

export async function applyOwnCommentEdit(
  db: Database,
  commentId: number,
  newBody: string,
  siteIdentity: SiteIdentitySettings,
) {
  const existing = await findCommentWithUserById(db, commentId)
  if (existing === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('comments.error.notFound'))
  }
  await assertEditableComment(db, existing)
  const updated = await persistOwnCommentEdit(db, commentId, existing, newBody, siteIdentity)
  if (updated === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('comments.error.updateFailed'))
  }
  return updated
}

export async function editOwnComment(
  db: Database,
  commentId: number,
  newBody: string,
  actor: Actor,
  siteIdentity: SiteIdentitySettings,
) {
  const existing = await findCommentWithUserById(db, commentId)
  if (existing === null || !isCommentOwner(actor, existing)) {
    throw new DomainError('NOT_FOUND')
  }
  await assertEditableComment(db, existing)
  const updated = await persistOwnCommentEdit(db, commentId, existing, newBody, siteIdentity)
  if (updated === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('comments.error.updateFailed'))
  }
  return updated
}

export async function requestOwnCommentDeletion(db: Database, commentId: number, actor: Actor) {
  const existing = await findCommentWithUserById(db, commentId)
  if (existing === null || !isCommentOwner(actor, existing)) {
    throw new DomainError('NOT_FOUND')
  }
  if (existing.deleteRequestedAt !== null) {
    return { comment: existing, changed: false }
  }
  await requestDeleteComment(db, commentId, actor.id)
  const updated = await findCommentWithUserById(db, commentId)
  if (updated === null) {
    throw new DomainError('NOT_FOUND')
  }
  return { comment: updated, changed: true }
}

export async function cancelOwnCommentDeletion(db: Database, commentId: number, actor: Actor) {
  const existing = await findCommentWithUserById(db, commentId)
  if (existing === null || !isCommentOwner(actor, existing)) {
    throw new DomainError('NOT_FOUND')
  }
  const ok = await clearDeleteRequest(db, commentId, actor.id)
  if (!ok) {
    throw new DomainError('CONFLICT', descriptorFor('comments.error.withdrawFailed'))
  }
  const updated = await findCommentWithUserById(db, commentId)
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
