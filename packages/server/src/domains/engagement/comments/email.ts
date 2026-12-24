import type { SiteIdentitySettings } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { EntityTarget } from '@kobato/db/sqlite/target'
import type { Comment, User } from '@kobato/db/sqlite/types'
import type { CommentAndUser } from '@kobato/server/domains/engagement/comments/types'
import type { SendResult } from '@kobato/server/infra/email/types'

import { escapeHtml } from '@kobato/api/floor/sanitize/escape-html'
import { sanitizeHtmlString } from '@kobato/api/floor/sanitize/sanitize-html'
import { findEntitySlugTitle } from '@kobato/db/sqlite/operations/content/entity-asset'
import { commentPlainText } from '@kobato/server/domains/engagement/comments/comment-body'
import { entityCommentUrl } from '@kobato/server/domains/publishing/model'
import { sendAdminNotification } from '@kobato/server/infra/email/admin-notification'
import { render } from '@kobato/server/infra/email/render'
import { sendEmail } from '@kobato/server/infra/email/sender'
import { AdminNotificationEmail } from '@kobato/server/infra/email/templates/AdminNotificationEmail'
import ApprovedComment from '@kobato/server/infra/email/templates/ApprovedComment'
import NewReply from '@kobato/server/infra/email/templates/NewReply'
import { emailTranslator } from '@kobato/server/infra/email/translator'
import { getLogger } from '@kobato/server/infra/logger'
import { createElement } from 'react'

const log = getLogger('comments.email')

function sanitizeCommentEmailHtml(html: string): string {
  return sanitizeHtmlString(html, 'comment-email')
}

async function commentBodyEmailHtml(comment: { body: string; content: string | null }): Promise<string> {
  if (comment.content !== null && comment.content !== '') {
    return sanitizeCommentEmailHtml(comment.content)
  }
  try {
    return escapeHtml(await commentPlainText(comment.body))
  } catch {
    return ''
  }
}

async function resolveEntity(
  db: Database,
  target: EntityTarget,
  website: string,
): Promise<{ title: string; url: string } | null> {
  const entity = await findEntitySlugTitle(db, target)
  if (entity === null) {
    return null
  }
  return { title: entity.title, url: entityCommentUrl(website, target.type, entity.slug) }
}

export async function sendNewComment(
  db: Database,
  commentInfo: CommentAndUser,
  target: EntityTarget,
  siteIdentity: Pick<SiteIdentitySettings, 'title' | 'website'>,
): Promise<SendResult> {
  const entity = await resolveEntity(db, target, siteIdentity.website)
  const commentHtml = await commentBodyEmailHtml(commentInfo)
  const t = emailTranslator()
  if (entity === null) {
    log.warn('Skipping new-comment email: target entity not found', { target })
    return { ok: false, reason: 'unconfigured', message: t.format('email.error.targetMissing') }
  }
  return sendAdminNotification({
    subject: t.format('email.newComment.subjectSuffix'),
    element: createElement(AdminNotificationEmail, {
      t,
      preview: t.format('email.newComment.preview', { title: entity.title }),
      title: t.format('email.newComment.title'),
      contextLine: { label: t.format('email.newComment.contextLabel'), link: { text: entity.title, href: entity.url } },
      mutedNote: commentInfo.isPending === true ? t.format('email.newComment.pendingNote') : undefined,
      rows: [{ html: commentHtml }],
      cta: { label: t.format('email.newComment.cta'), href: `${entity.url}#user-comment-${commentInfo.id}` },
    }),
  })
}

export async function sendNewReply(
  db: Database,
  sourceUser: User,
  source: Comment,
  reply: CommentAndUser,
  target: EntityTarget,
  siteIdentity: Pick<SiteIdentitySettings, 'title' | 'website'>,
): Promise<SendResult> {
  const entity = await resolveEntity(db, target, siteIdentity.website)
  const sourceHtml = await commentBodyEmailHtml(source)
  const replyHtml = await commentBodyEmailHtml(reply)
  const t = emailTranslator()
  if (entity === null) {
    log.warn('Skipping reply email: target entity not found', { target })
    return { ok: false, reason: 'unconfigured', message: t.format('email.error.targetMissing') }
  }
  const html = render(
    createElement(NewReply, {
      t,
      receiver: sourceUser.name,
      postTitle: entity.title,
      postLink: entity.url,
      sourceContent: sourceHtml,
      replyContent: replyHtml,
      replyLink: `${entity.url}#user-comment-${reply.id}`,
    }),
  )
  return sendEmail(sourceUser.email, t.format('email.newReply.subject', { siteTitle: siteIdentity.title }), html)
}

export async function sendApprovedComment(
  db: Database,
  comment: Comment,
  user: User,
  target: EntityTarget,
  siteIdentity: Pick<SiteIdentitySettings, 'title' | 'website'>,
): Promise<SendResult> {
  const entity = await resolveEntity(db, target, siteIdentity.website)
  const commentHtml = await commentBodyEmailHtml(comment)
  const t = emailTranslator()
  if (entity === null) {
    log.warn('Skipping approval email: target entity not found', { target })
    return { ok: false, reason: 'unconfigured', message: t.format('email.error.targetMissing') }
  }
  const html = render(
    createElement(ApprovedComment, {
      t,
      receiver: user.name,
      postTitle: entity.title,
      postLink: entity.url,
      commentContent: commentHtml,
      commentLink: `${entity.url}#user-comment-${comment.id}`,
    }),
  )
  return sendEmail(user.email, t.format('email.commentApproved.subject', { siteTitle: siteIdentity.title }), html)
}
