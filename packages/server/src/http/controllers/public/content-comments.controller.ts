import { contentCommentsContract } from '@kobato/api/rpc/public/content'

import { resolveMetricTarget } from '../../../domains/comments/services/shared'
import { implementPublic } from '../../orpc-base'
import { loadCommentsAndItems } from '../../pipelines/comments'

export const contentCommentsByKey = implementPublic(contentCommentsContract).byKey.handler(
  async ({ input, context }) => {
    const target = await resolveMetricTarget(context.db, input.pageKey)
    return loadCommentsAndItems(context.db, context.session, target)
  },
)
