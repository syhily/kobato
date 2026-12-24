import type { AdminCommentWire } from '@kobato/api/contracts/admin/comments'
import type { SiteIdentitySettings } from '@kobato/api/floor/settings/types'
import type { Assert, Equals } from '@kobato/api/floor/utils/type-equals'
import type { PendingCommentRow } from '@kobato/db/sqlite/operations/engagement/comment'
import type { AdminComment, CommentAndUser, CommentItem } from '@kobato/server/domains/engagement/comments/types'
import type z from 'zod'

import { type CommentItemWire, type LatestComment, commentBaseDto } from '@kobato/api/contracts/public/comments'
import { withCommentBadgeTextColor } from '@kobato/server/domains/engagement/comments/badge'
import { toCommentMarkdown } from '@kobato/server/domains/engagement/comments/comment-body'
import { entityPermalink, trimSiteSuffix } from '@kobato/server/domains/publishing/model'

type _publicWireKeyParity = Assert<
  Equals<keyof z.output<typeof commentBaseDto>, keyof Omit<CommentAndUser, 'ua' | 'ip' | 'email'>>
>

export function toLatestComment(
  row: PendingCommentRow,
  siteIdentity: Pick<SiteIdentitySettings, 'title' | 'titleSeparator'>,
): LatestComment {
  const slug = row.slug ?? ''
  const path = slug === '' ? '/' : `${entityPermalink(row.type, slug)}/`
  return {
    title: trimSiteSuffix(row.title, siteIdentity),
    author: row.author ?? '',
    authorLink: row.authorLink ?? '',
    permalink: `${path}#user-comment-${row.id}`,
  }
}

function asString(value: number | string | null | undefined): string {
  if (typeof value === 'string') {
    return value
  }
  return String(value ?? '')
}

function asNullableString(value: number | string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null
  }
  return typeof value === 'string' ? value : String(value)
}

function asIso(value: Date | string | null | undefined): string {
  if (value === null || value === undefined) {
    return ''
  }
  return typeof value === 'string' ? value : value.toISOString()
}

function asNullableIso(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null
  }
  return typeof value === 'string' ? value : value.toISOString()
}

function projectPublicCommentBase(row: CommentAndUser): CommentItemWire {
  return {
    id: asString(row.id),
    createAt: asIso(row.createAt),
    updatedAt: asIso(row.updatedAt),
    deleteAt: asNullableIso(row.deleteAt),
    deleteRequestedAt: row.deleteRequestedAt === undefined ? undefined : asNullableIso(row.deleteRequestedAt),
    body: toCommentMarkdown(row.body),
    content: row.content ?? null,
    type: row.type,
    ownerId: asNullableString(row.ownerId),
    userId: asString(row.userId),
    isVerified: row.isVerified,
    rid: row.rid,
    isCollapsed: row.isCollapsed,
    isPending: row.isPending,
    isPinned: row.isPinned,
    voteUp: row.voteUp,
    voteDown: row.voteDown,
    rootId: asNullableString(row.rootId),
    name: row.name,
    emailVerified: row.emailVerified,
    link: row.link,
    badgeName: row.badgeName,
    badgeColor: row.badgeColor,
    badgeTextColor: row.badgeTextColor,
  }
}

function projectAdminCommentBase(
  row: CommentAndUser,
): Omit<AdminCommentWire, 'pageTitle' | 'pagePublicId' | 'pageCover' | 'pagePermalink'> {
  return {
    ...projectPublicCommentBase(row),
    content: row.content,
    ua: row.ua,
    ip: row.ip,
    email: row.email,
  }
}

export function asCommentItemWire(comment: CommentItem | CommentAndUser): CommentItemWire {
  const wire = withCommentBadgeTextColor(projectPublicCommentBase(comment))
  if ('children' in comment && comment.children) {
    wire.children = comment.children.map((c) => asCommentItemWire(c))
  }
  if ('childrenTruncated' in comment && comment.childrenTruncated !== undefined) {
    wire.childrenTruncated = comment.childrenTruncated
  }
  if ('childrenTotal' in comment && comment.childrenTotal !== undefined) {
    wire.childrenTotal = comment.childrenTotal
  }
  return wire
}

export function asCommentItemsWire(comments: CommentItem[]): CommentItemWire[] {
  return comments.map((c) => asCommentItemWire(c))
}

export function asAdminCommentsWire(comments: AdminComment[]): AdminCommentWire[] {
  return comments.map((row) => ({
    ...projectAdminCommentBase(row),
    pageTitle: row.pageTitle,
    pagePublicId: row.pagePublicId,
    pageCover: row.pageCover,
    pagePermalink: row.pagePermalink,
  }))
}
