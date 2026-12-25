import type { CommentReq } from '@kobato/api/contracts/public/comments'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { EntityTarget } from '@kobato/db/sqlite/target'
import type { NewComment } from '@kobato/db/sqlite/types'
import type { CommentAndUser } from '@kobato/server/domains/engagement/comments/types'
import type { BlogSession } from '@kobato/server/domains/identity/types'
import type { RequestFacts } from '@kobato/server/infra/http/request-facts'

import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { idFromString } from '@kobato/api/floor/utils/id'
import {
  findCommentRootId,
  findCommentWithSourceUser,
  recentCommentsForUserDedupe,
} from '@kobato/db/sqlite/operations/engagement/comment'
import { countApprovedCommentsByUser, insertComment } from '@kobato/db/sqlite/operations/engagement/comment-mutate'
import { hasRegisteredAccount, insertCommentUser, updateLastLogin } from '@kobato/db/sqlite/operations/identity/user'
import { withCommentBadgeTextColor } from '@kobato/server/domains/engagement/comments/badge'
import { canonicalizeCommentBody } from '@kobato/server/domains/engagement/comments/canonicalize'
import { sendNewComment, sendNewReply } from '@kobato/server/domains/engagement/comments/email'
import {
  DEDUPE_SAMPLE_LIMIT,
  DEDUPE_WINDOW_MS,
  decideInitialPending,
  decideCommenterGate,
  decideContentGate,
  decideEmailGate,
} from '@kobato/server/domains/engagement/comments/policy'
import { findEntityTargetByKey } from '@kobato/server/domains/publishing/query'
import { getActiveRuntime } from '@kobato/server/infra/active-runtime'
import { requireEmailEnv, type EmailEnv } from '@kobato/server/infra/email/env'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import { createHash } from 'node:crypto'

const log = getLogger('comments.loader')

function hashContent(content: string): string {
  return createHash('sha256').update(content).digest('hex')
}

interface ValidatedSubmission {
  target: EntityTarget
  user: NonNullable<Awaited<ReturnType<typeof insertCommentUser>>>
  canonicalBody: NewComment['body']
  contentSnapshot: string
  contentHash: string
  rootId: number
}

async function validateSubmission(
  db: Database,
  commentReq: CommentReq,
  facts: RequestFacts,
  clientAddress: string,
  session: BlogSession,
): Promise<ValidatedSubmission> {
  const target = await findEntityTargetByKey(db, commentReq.page_key)
  if (target === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('comments.error.targetPageMissing'))
  }

  const loginUser = session.get('user')
  const emailRegistered = loginUser === undefined ? await hasRegisteredAccount(db, commentReq.email) : false
  const emailFailure = decideEmailGate(loginUser, emailRegistered)
  if (emailFailure) {
    throw new DomainError(emailFailure.code, emailFailure.descriptor)
  }

  const u = await insertCommentUser(db, commentReq.name, commentReq.email, commentReq.link || '')
  if (u === null) {
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('comments.error.userCreateFailed'))
  }

  const commenterFailure = decideCommenterGate(loginUser, u)
  if (commenterFailure) {
    throw new DomainError(commenterFailure.code, commenterFailure.descriptor)
  }

  const { body: canonicalBody, content: contentSnapshot } = await canonicalizeCommentBody(commentReq.body)
  const contentHash = hashContent(contentSnapshot)

  const recentRows =
    u.role === 'admin'
      ? []
      : await recentCommentsForUserDedupe(db, u.id, new Date(Date.now() - DEDUPE_WINDOW_MS), DEDUPE_SAMPLE_LIMIT)
  const recentContentHashes = recentRows.map((c) => c.contentHash).filter((h): h is string => h !== null)
  const contentFailure = decideContentGate({
    role: u.role,
    contentLength: contentSnapshot.length,
    contentHash,
    recentContentHashes,
  })
  if (contentFailure) {
    throw new DomainError(contentFailure.code, contentFailure.descriptor)
  }

  await updateLastLogin(db, u.id, clientAddress, facts.userAgent)

  let rootId = 0
  if (commentReq.rid !== undefined && commentReq.rid !== 0) {
    const ridBig = idFromString(commentReq.rid)
    const parentRoot = await findCommentRootId(db, ridBig)
    rootId = parentRoot !== null && parentRoot !== 0 ? parentRoot : ridBig
  }

  return { target, user: u, canonicalBody, contentSnapshot, contentHash, rootId }
}

async function persistComment(
  db: Database,
  commentReq: CommentReq,
  sub: ValidatedSubmission,
  ua: string | null,
  ip: string,
): Promise<CommentAndUser> {
  const newComment: NewComment = {
    content: sub.contentSnapshot,
    body: sub.canonicalBody,
    type: sub.target.type,
    ownerId: sub.target.ownerId,
    userId: sub.user.id,
    isVerified: sub.user.emailVerified,
    ua,
    ip,
    rid: commentReq.rid || 0,
    isCollapsed: false,
    isPinned: false,
    contentHash: sub.contentHash,
    voteUp: 0,
    voteDown: 0,
    rootId: sub.rootId,
  }
  const isPending = decideInitialPending(countApprovedCommentsByUser(db, newComment.userId))
  const cr = insertComment(db, { ...newComment, isPending })
  if (cr === null) {
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('comments.error.createFailed'))
  }

  const { createdAt, deletedAt, ...commentRest } = cr
  return withCommentBadgeTextColor({
    ...commentRest,
    createAt: createdAt,
    deleteAt: deletedAt,
    name: sub.user.name,
    email: sub.user.email,
    emailVerified: sub.user.emailVerified,
    link: sub.user.link,
    badgeName: sub.user.badgeName,
    badgeColor: sub.user.badgeColor,
    badgeTextColor: sub.user.badgeTextColor,
  })
}

async function notifyCommentCreated(
  db: Database,
  info: CommentAndUser,
  target: EntityTarget,
  settings: BlogSettingsBundle | null,
  transport?: EmailEnv['transport'],
): Promise<void> {
  const resolveTransport = transport ?? getActiveRuntime()?.mail.resolveTransport
  const sends: Promise<unknown>[] = []
  if (info.email !== requireBlogSettingsSection('siteIdentity', settings).author.email) {
    sends.push(
      sendNewComment(db, info, target, requireEmailEnv(settings, resolveTransport)).catch((error: unknown) => {
        log.error('Failed to send new comment notification email', { error })
      }),
    )
  }
  if (info.rid !== 0) {
    const source = await findCommentWithSourceUser(db, idFromString(info.rid))
    if (source) {
      sends.push(
        sendNewReply(db, source.user, source.comment, info, target, requireEmailEnv(settings, resolveTransport)).catch(
          (error: unknown) => {
            log.error('failed to send new reply email', { error })
          },
        ),
      )
    }
  }
  await Promise.all(sends)
}

export async function createComment(
  db: Database,
  commentReq: CommentReq,
  facts: RequestFacts,
  clientAddress: string,
  session: BlogSession,
  settings: BlogSettingsBundle | null,
  transport?: EmailEnv['transport'],
): Promise<CommentAndUser> {
  const sub = await validateSubmission(db, commentReq, facts, clientAddress, session)
  const info = await persistComment(db, commentReq, sub, facts.userAgent, clientAddress)
  await notifyCommentCreated(db, info, sub.target, settings, transport)
  return info
}
