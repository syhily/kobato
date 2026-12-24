import { musicContract } from '@kobato/api/rpc/public/music'
import { getMusicMetaForPlayer } from '@kobato/server/domains/music/query'
import { implementForAccess, localizedOrpcError, resourceRateLimit } from '@kobato/server/http/orpc-base'

const impl = implementForAccess(musicContract, 'public').use(resourceRateLimit)

const get = impl.get.handler(async ({ input, context }) => {
  const meta = await getMusicMetaForPlayer(context.db, input.id)
  if (meta === null) {
    throw localizedOrpcError(context, 'NOT_FOUND', 'music.error.notFoundOrOffline')
  }
  return { music: meta }
})

export const musicRouter = impl.router({
  get,
})
