import { imagesContract } from '@kobato/api/rpc/public/images'
import { resolveImageRef } from '@kobato/server/domains/media/query'
import { implementForAccess, resourceRateLimit } from '@kobato/server/http/orpc-base'

const impl = implementForAccess(imagesContract, 'public')

const resolveThumbhash = impl.resolveThumbhash.use(resourceRateLimit).handler(async ({ input, context }) => {
  const image = await resolveImageRef(context.db, input.src)
  return {
    thumbhash: image?.thumbhash ?? null,
    width: image?.width ?? null,
    height: image?.height ?? null,
  }
})

export const imageRouter = impl.router({ resolveThumbhash })
