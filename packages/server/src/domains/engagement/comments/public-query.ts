import type { LatestComment } from '@kobato/api/contracts/public/comments'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { EntityTarget } from '@kobato/db/sqlite/target'
import type { CommentAndUser, CommentItem, Comments } from '@kobato/server/domains/engagement/comments/types'
import type { BlogSession } from '@kobato/server/domains/identity/types'

import { hasAtLeast } from '@kobato/api/floor/auth/roles'
import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { getSidebarWidgetCount } from '@kobato/api/floor/settings/presentation'
import { idFromString } from '@kobato/api/floor/utils/id'
import {
  commentFingerprintRows,
  countApprovedCommentsByUser,
  countCommentsAndRoots,
  findChildComments,
  findCommentWithUserById,
  findCommentsByIds,
  findRootComments,
} from '@kobato/db/sqlite/operations/engagement/comment'
import {
  adminUserIds,
  commentsByIds,
  latestDistinctCommentIds,
} from '@kobato/db/sqlite/operations/engagement/comment-digest'
import { ensureMetric } from '@kobato/db/sqlite/operations/system/metric'
import { toCommentMarkdown } from '@kobato/server/domains/engagement/comments/comment-body'
import { toLatestComment } from '@kobato/server/domains/engagement/comments/projection'
import { userSession } from '@kobato/server/domains/identity/service'
import { getLogger } from '@kobato/server/infra/logger'
import { createHash } from 'node:crypto'

const log = getLogger('comments.parse')

export async function hasApprovedComments(db: Database, userId: number): Promise<boolean> {
  return countApprovedCommentsByUser(db, userId) >= 1
}

export async function latestComments(db: Database, settings: BlogSettingsBundle | null): Promise<LatestComment[]> {
  const limit = getSidebarWidgetCount(requireBlogSettingsSection('sidebar', settings), 'recentComments')
  const ids = await adminUserIds(db)
  const distinctIds = await latestDistinctCommentIds(db, ids, limit)
  const rows = await commentsByIds(db, distinctIds, limit)
  const siteIdentity = requireBlogSettingsSection('siteIdentity', settings)
  return rows.map((row) => toLatestComment(row, siteIdentity))
}

export async function commentThreadFingerprint(db: Database, target: EntityTarget): Promise<string> {
  const rows = await commentFingerprintRows(db, target)
  const hash = createHash('sha256')
  for (const row of rows) {
    hash.update(JSON.stringify(row))
    hash.update('\0')
  }
  return hash.digest('hex').slice(0, 32)
}

export async function loadComments(
  db: Database,
  session: BlogSession,
  target: EntityTarget,
  offset: number,
  options: { ensurePage?: boolean; settings: BlogSettingsBundle | null },
): Promise<Comments | null> {
  const ensurePage = options.ensurePage ?? true
  const user = userSession(session)
  const role = user?.role ?? null
  const pendingArray: boolean[] = hasAtLeast(role, 'admin') ? [false, true] : [false]
  const currentUserId = user?.id ? idFromString(user.id) : undefined

  const [, counts, rootComments] = await Promise.all([
    ensurePage ? ensureMetric(db, target) : Promise.resolve(null),
    countCommentsAndRoots(db, target, pendingArray, currentUserId),
    findRootComments(
      db,
      target,
      pendingArray,
      offset,
      requireBlogSettingsSection('comments', options.settings).comments.size,
      currentUserId,
    ),
  ])
  const childComments = await findChildComments(
    db,
    target,
    pendingArray,
    rootComments.map((c) => c.id),
    currentUserId,
  )

  return {
    count: counts.total,
    roots_count: counts.roots,
    comments: [...rootComments, ...childComments],
  }
}

const MAX_RID_WALK = 256

export const MAX_THREAD_CHILDREN = 100

function resolveVisibleParentRid(commentId: number, rid: number | null, byId: Map<string, CommentAndUser>): number {
  if (rid === 0 || rid === null || rid === undefined) {
    return 0
  }

  const seen = new Set<number>()
  seen.add(commentId)

  let nextRid: number | null = rid
  for (let step = 0; step < MAX_RID_WALK; step++) {
    if (nextRid === 0 || nextRid === null) {
      return 0
    }
    if (seen.has(nextRid)) {
      return 0
    }
    seen.add(nextRid)

    const parent = byId.get(String(nextRid))
    if (parent === undefined) {
      return 0
    }
    if (parent.deleteAt === null) {
      return nextRid
    }
    nextRid = parent.rid
  }

  log.warn('comment rid walk hit MAX_RID_WALK limit, truncating to root', {
    commentId,
    limit: MAX_RID_WALK,
  })
  return 0
}

export async function listCommentsByIds(db: Database, ids: number[]): Promise<CommentItem[]> {
  return parseComments(await findCommentsByIds(db, ids))
}

export async function loadCommentMarkdown(db: Database, id: number): Promise<string | null> {
  const comment = await findCommentWithUserById(db, id)
  return comment === null ? null : toCommentMarkdown(comment.body)
}

export async function parseComments(comments: CommentAndUser[]): Promise<CommentItem[]> {
  const byId = new Map<string, CommentAndUser>()
  for (const c of comments) {
    byId.set(String(c.id), c)
  }

  const rewritten: CommentAndUser[] = []
  for (const c of comments) {
    if (c.deleteAt !== null) {
      continue
    }
    const commentIdNumeric = c.id
    const resolvedRid = Number.isFinite(commentIdNumeric) ? resolveVisibleParentRid(commentIdNumeric, c.rid, byId) : 0
    rewritten.push({ ...c, rid: resolvedRid })
  }

  const childComments = Object.groupBy(
    rewritten.filter((comment) => !rootCommentFilter(comment)),
    (c) => String(c.rid),
  )

  return rewritten.filter(rootCommentFilter).map((comment) => capThreadChildren(commentItems(comment, childComments)))
}

function rootCommentFilter(comment: CommentAndUser): boolean {
  return comment.rid === 0 || comment.rid === null || comment.rid === undefined
}

function commentItems(comment: CommentAndUser, childComments: Partial<Record<string, CommentAndUser[]>>): CommentItem {
  const children = childComments[`${comment.id}`]
  if (children === undefined) {
    return comment
  }

  return { ...comment, children: children.map((child) => commentItems(child, childComments)) }
}

function threadChildCount(comment: CommentItem): number {
  const children = comment.children ?? []
  return children.reduce((sum, child) => sum + 1 + threadChildCount(child), 0)
}

function trimThreadChildren(comment: CommentItem, budget: { remaining: number }): CommentItem {
  if (comment.children === undefined) {
    return comment
  }
  if (budget.remaining <= 0) {
    return { ...comment, children: [] }
  }
  const children: CommentItem[] = []
  for (const child of comment.children) {
    if (budget.remaining <= 0) {
      break
    }
    budget.remaining -= 1
    children.push(trimThreadChildren(child, budget))
  }
  return { ...comment, children }
}

function capThreadChildren(root: CommentItem): CommentItem {
  const total = threadChildCount(root)
  if (total <= MAX_THREAD_CHILDREN) {
    return root
  }
  const trimmed = trimThreadChildren(root, { remaining: MAX_THREAD_CHILDREN })
  return { ...trimmed, childrenTruncated: true, childrenTotal: total }
}
