import { contentCommentsContract } from '@kobato/api/rpc/public/content'
import { resolveMetricTarget } from '@kobato/server/domains/comments/services/shared'
import { implementPublic } from '@kobato/server/http/orpc-base'
import { loadCommentsAndItems } from '@kobato/server/http/pipelines/comments'

export const contentCommentsByKey = implementPublic(contentCommentsContract).byKey.handler(
  async ({ input, context }) => {
    const target = await resolveMetricTarget(context.db, input.pageKey)
    return loadCommentsAndItems(context.db, context.session, target)
  },
)
