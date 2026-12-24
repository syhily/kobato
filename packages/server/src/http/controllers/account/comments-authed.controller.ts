import { parseCommentEntity, serializeCommentEntity } from '@kobato/api/contracts/public/comments'
import { idFromString } from '@kobato/api/floor/utils/id'
import { commentsAuthedContract } from '@kobato/api/rpc/account/comments'
import { countMyComments, listMyCommentEntities } from '@kobato/db/sqlite/operations/engagement/comment-account'
import { loadMineCommentsPage, resolveCommentEntity } from '@kobato/server/domains/comments/mine-comments'
import { implementAuthed } from '@kobato/server/http/orpc-base'

const impl = implementAuthed(commentsAuthedContract)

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

export const commentsAuthedRouter = impl.router({
  loadMine,
  searchMineEntities,
  myCounts,
  resolveEntity,
})
