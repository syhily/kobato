import { likesContract } from '@kobato/api/rpc/public/likes'
import {
  consumeLikeAndDecrement,
  existsActiveLikeToken,
  countEntityLikes,
} from '@kobato/db/sqlite/operations/engagement/like'
import { increaseLikes } from '@kobato/server/domains/engagement/likes'
import { findEntityTargetByKey, resolveEntityTargetByKey } from '@kobato/server/domains/publishing/entity-target'
import { implementForAccess, localizedOrpcError } from '@kobato/server/http/orpc-base'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { tryLikeIncreaseRateLimit } from '@kobato/server/infra/rate-limit'

const impl = implementForAccess(likesContract, 'public')

const increaseLike = impl.increase.handler(async ({ input, context }) => {
  const limit = await tryLikeIncreaseRateLimit(context.clientAddress)
  if (limit.exceeded) {
    throw localizedOrpcError(context, 'TOO_MANY_REQUESTS', 'likes.error.rateLimited')
  }
  const target = await resolveEntityTargetByKey(context.db, input.key)
  return { ...(await increaseLikes(context.db, target)), key: input.key }
})

const decreaseLike = impl.decrease.handler(async ({ input, context }) => {
  const target = await resolveEntityTargetByKey(context.db, input.key)
  const consumed = consumeLikeAndDecrement(context.db, target, input.token)
  if (!consumed) {
    throw new DomainError('BAD_REQUEST', descriptorFor('likes.error.stale'))
  }
  return { key: input.key, likes: await countEntityLikes(context.db, target) }
})

const validateLike = impl.validate.handler(async ({ input, context }) => {
  const target = await findEntityTargetByKey(context.db, input.key)
  if (target === null) {
    return { key: input.key, valid: false }
  }
  return { key: input.key, valid: await existsActiveLikeToken(context.db, target, input.token) }
})

export const likesRouter = impl.router({
  increase: increaseLike,
  decrease: decreaseLike,
  validate: validateLike,
})
