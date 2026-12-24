import type { DetailPageComments } from '@kobato/api/contracts/public/comments'
import type { CommentFormUser } from '@kobato/api/floor/catalog/model'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { EntityTarget } from '@kobato/db/sqlite/target'
import type { BlogSession, SessionUser } from '@kobato/server/domains/auth/session-storage'

import { metricVoteUp as queryLikes } from '@kobato/db/sqlite/operations/engagement/like'
import { ensureMetric as ensureCommentPage } from '@kobato/db/sqlite/operations/system/metric'
import { userSession } from '@kobato/server/domains/auth/primitives'
import { asCommentItemsWire } from '@kobato/server/domains/comments/projection'
import {
  commentThreadFingerprint,
  loadComments,
  parseComments,
} from '@kobato/server/domains/comments/services/public-query'
import { loadSidebarData } from '@kobato/server/http/pipelines/sidebar'

function toCommentFormUser(user: SessionUser | undefined): CommentFormUser | undefined {
  if (user === undefined) {
    return undefined
  }
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    website: user.website,
    admin: user.role === 'admin',
  }
}

export async function loadCommentsAndItems(
  db: Database,
  session: BlogSession,
  target: EntityTarget,
): Promise<DetailPageComments> {
  const commentData = await loadComments(db, session, target, 0, { ensurePage: false })
  const commentItems = commentData && commentData.comments.length > 0 ? await parseComments(commentData.comments) : []
  return { commentData, commentItems: asCommentItemsWire(commentItems) }
}

export async function loadDetailPageCritical(
  db: Database,
  session: BlogSession,
  target: EntityTarget,
  settings: BlogSettingsBundle | null,
) {
  const user = userSession(session)
  const currentUser = toCommentFormUser(user)

  const [metricRow, likes, sidebar, commentsFingerprint] = await Promise.all([
    ensureCommentPage(db, target),
    queryLikes(db, target),
    loadSidebarData(db, session, settings),
    commentThreadFingerprint(db, target),
  ])

  return {
    commentKey: metricRow.publicId,
    likes,
    currentUser,
    commentsFingerprint,
    ...sidebar,
  }
}
