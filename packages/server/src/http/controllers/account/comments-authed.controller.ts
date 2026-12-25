import { parseCommentEntity, serializeCommentEntity } from '@kobato/api/contracts/public/comments'
import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { idFromString } from '@kobato/api/floor/utils/id'
import { commentsAuthedContract } from '@kobato/api/rpc/account/comments'
import { countMyComments, listMyCommentEntities } from '@kobato/db/sqlite/operations/engagement/comment-account'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import { loadMineCommentsPage, resolveCommentEntity } from '@kobato/server/domains/engagement/comments/mine-comments'
import {
  cancelOwnCommentDeletion,
  editOwnComment,
  requestOwnCommentDeletion,
} from '@kobato/server/domains/engagement/comments/moderate'
import { asCommentItemWire } from '@kobato/server/domains/engagement/comments/projection'
import { actorOf } from '@kobato/server/domains/identity/types'
import { implementForAccess } from '@kobato/server/http/orpc-base'

const impl = implementForAccess(commentsAuthedContract, 'authenticated')

const loadMine = impl.loadMine.handler(async ({ input, context }) => {
  const actor = actorOf(context.viewer)
  const entity = input.entity ? parseCommentEntity(input.entity) : null
  return loadMineCommentsPage(context.db, actor.id, input.offset, input.limit, {
    status: input.status,
    q: input.q,
    entity: entity ?? undefined,
  })
})

const searchMineEntities = impl.searchMineEntities.handler(async ({ input, context }) => {
  const actor = actorOf(context.viewer)
  const rows = await listMyCommentEntities(context.db, actor.id, { q: input.q })
  return {
    entities: rows.map((e) => ({
      value: serializeCommentEntity({ type: e.type, ownerId: e.ownerId }),
      label: e.title,
    })),
  }
})

const myCounts = impl.myCounts.handler(({ context }) => countMyComments(context.db, actorOf(context.viewer).id))

const resolveEntity = impl.resolveEntity.handler(async ({ input, context }) => {
  const parsed = parseCommentEntity(input.entity)
  if (parsed === null) {
    return null
  }
  return resolveCommentEntity(context.db, parsed)
})

const updateOwn = impl.updateOwn.handler(async ({ input, context }) => {
  const siteIdentity = requireBlogSettingsSection('siteIdentity', context.settings)
  const updated = await editOwnComment(
    context.db,
    idFromString(input.commentId),
    input.body,
    actorOf(context.viewer),
    siteIdentity,
  )
  recordAuditEventFromContext(context, {
    action: 'comment_own_updated',
    resourceType: 'comment',
    resourceId: input.commentId,
  })
  return { comment: asCommentItemWire(updated) }
})

const requestDeleteOwn = impl.requestDeleteOwn.handler(async ({ input, context }) => {
  const { comment, changed } = await requestOwnCommentDeletion(
    context.db,
    idFromString(input.commentId),
    actorOf(context.viewer),
  )
  if (changed) {
    recordAuditEventFromContext(context, {
      action: 'comment_delete_requested',
      resourceType: 'comment',
      resourceId: input.commentId,
    })
  }
  return { comment: asCommentItemWire(comment) }
})

const cancelDeleteOwn = impl.cancelDeleteOwn.handler(async ({ input, context }) => {
  const updated = await cancelOwnCommentDeletion(context.db, idFromString(input.commentId), actorOf(context.viewer))
  recordAuditEventFromContext(context, {
    action: 'comment_delete_request_cancelled',
    resourceType: 'comment',
    resourceId: input.commentId,
  })
  return { comment: asCommentItemWire(updated) }
})

export const commentsAuthedRouter = impl.router({
  loadMine,
  searchMineEntities,
  myCounts,
  resolveEntity,
  updateOwn,
  requestDeleteOwn,
  cancelDeleteOwn,
})
