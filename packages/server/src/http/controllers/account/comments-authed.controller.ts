import { parseCommentEntity, serializeCommentEntity } from '@kobato/api/contracts/public/comments'
import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { idFromString } from '@kobato/api/floor/utils/id'
import { commentsAuthedContract } from '@kobato/api/rpc/account/comments'
import { countMyComments, listMyCommentEntities } from '@kobato/db/sqlite/operations/engagement/comment-account'
import { loadMineCommentsPage, resolveCommentEntity } from '@kobato/server/domains/engagement/comments/mine-comments'
import {
  cancelOwnCommentDeletion,
  editOwnComment,
  requestOwnCommentDeletion,
} from '@kobato/server/domains/engagement/comments/moderate'
import { asCommentItemWire } from '@kobato/server/domains/engagement/comments/projection'
import { toActor } from '@kobato/server/domains/identity/service'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

const impl = implementForAccess(commentsAuthedContract, 'authenticated')

const loadMine = impl.loadMine.handler(async ({ input, context }) => {
  const userId = idFromString(context.viewer.id)
  const entity = input.entity ? parseCommentEntity(input.entity) : null
  const filters = {
    status: input.status,
    q: input.q,
    entity: entity ?? undefined,
  }
  return loadMineCommentsPage(context.db, userId, input.offset, Math.min(input.limit, 100), filters)
})

const searchMineEntities = impl.searchMineEntities.handler(async ({ input, context }) => {
  const userId = idFromString(context.viewer.id)
  const rows = await listMyCommentEntities(context.db, userId, { q: input.q })
  return {
    entities: rows.map((e) => ({
      value: serializeCommentEntity({ type: e.type, ownerId: e.ownerId }),
      label: e.title,
    })),
  }
})

const myCounts = impl.myCounts.handler(async ({ context }) =>
  countMyComments(context.db, idFromString(context.viewer.id)),
)

const resolveEntity = impl.resolveEntity.handler(async ({ input, context }) => {
  const parsed = parseCommentEntity(input.entity)
  if (parsed === null) {
    return null
  }
  return resolveCommentEntity(context.db, parsed)
})

const updateOwn = impl.updateOwn.handler(async ({ input, context }) => {
  const commentId = input.commentId ? idFromString(input.commentId) : 0
  if (commentId === 0) {
    throw new DomainError('BAD_REQUEST', descriptorFor('comments.error.commentIdRequired'))
  }
  const siteIdentity = requireBlogSettingsSection('siteIdentity', context.settings)
  const updated = await editOwnComment(
    context.db,
    input.commentId,
    input.body,
    toActor(context.viewer),
    context,
    siteIdentity,
  )
  return { comment: asCommentItemWire(updated) }
})

const requestDeleteOwn = impl.requestDeleteOwn.handler(async ({ input, context }) => {
  const updated = await requestOwnCommentDeletion(context.db, input.commentId, toActor(context.viewer), context)
  return { comment: asCommentItemWire(updated) }
})

const cancelDeleteOwn = impl.cancelDeleteOwn.handler(async ({ input, context }) => {
  const updated = await cancelOwnCommentDeletion(context.db, input.commentId, toActor(context.viewer), context)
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
