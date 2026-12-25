import type { WebmentionReceiveOutput } from '@kobato/api/contracts/public/webmentions'

import { isWebmentionReceiveEnabled } from '@kobato/api/floor/settings/getters'
import { webmentionsContract } from '@kobato/api/rpc/public/webmentions'
import { enqueueWebmention } from '@kobato/server/domains/engagement/webmentions/inbox-enqueue'
import { webmentionReceiveSchema } from '@kobato/server/domains/engagement/webmentions/schema'
import { loadPublicWebmentionsForTarget } from '@kobato/server/domains/engagement/webmentions/service'
import { resolveEntityTargetByKey } from '@kobato/server/domains/publishing/query'
import { implementForAccess, rateLimitByIp } from '@kobato/server/http/orpc-base'
import { descriptorFor, DomainError } from '@kobato/server/infra/http/errors'

const INVALID_WEBMENTION_MESSAGE = 'Invalid webmention request: source and target must be valid http(s) URLs'
const DISABLED_WEBMENTION_MESSAGE = 'This endpoint no longer accepts webmentions'

const list = implementForAccess(webmentionsContract, 'public').list.handler(async ({ input, context }) => {
  const target = await resolveEntityTargetByKey(context.db, input.page_key)
  const webmentions = await loadPublicWebmentionsForTarget(
    context.db,
    target,
    context.settings?.webmentions?.webmention.displayOnPosts !== false,
  )
  return { webmentions }
})

const receive = implementForAccess(webmentionsContract, 'public')
  .receive.use(rateLimitByIp('webmention', 'resource'))
  .handler(async ({ input, context }): Promise<WebmentionReceiveOutput> => {
    if (context.settings === null) {
      throw new DomainError('NOT_FOUND', descriptorFor('webmentions.error.targetNotFound'))
    }
    if (!isWebmentionReceiveEnabled(context.settings)) {
      return { kind: 'disabled', message: DISABLED_WEBMENTION_MESSAGE }
    }
    const parsed = webmentionReceiveSchema.safeParse(input)
    if (!parsed.success) {
      return { kind: 'invalid', message: INVALID_WEBMENTION_MESSAGE }
    }
    await enqueueWebmention(context.db, parsed.data, context.settings.siteIdentity?.website ?? '', context.runtime.jobs)
    return { kind: 'accepted' }
  })

export const webmentionPublicRouter = implementForAccess(webmentionsContract, 'public').router({
  list,
  receive,
})
