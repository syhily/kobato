import { musicContract } from '@kobato/api/rpc/public/music'
import { getMusicMetaForPlayer } from '@kobato/server/domains/music/query'
import { implementForAccess, resourceRateLimit } from '@kobato/server/http/orpc-base'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

const impl = implementForAccess(musicContract, 'public').use(resourceRateLimit)

const get = impl.get.handler(async ({ input, context }) => {
  const meta = await getMusicMetaForPlayer(context.db, input.id, context.settings)
  if (meta === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('music.error.notFoundOrOffline'))
  }
  return { music: meta }
})

export const musicRouter = impl.router({
  get,
})
