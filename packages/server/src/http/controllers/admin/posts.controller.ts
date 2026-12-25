import { idFromString } from '@kobato/api/floor/utils/id'
import { adminPostsContract } from '@kobato/api/rpc/admin/posts'
import { findEntityMetaById } from '@kobato/db/sqlite/operations/content/entity-meta'
import { findTagNamesByPostId } from '@kobato/db/sqlite/operations/taxonomy/tag'
import { getAnalyticsReader } from '@kobato/server/bootstrap/analytics-lifecycle'
import { loadAnalyticsOverview, parseAnalyticsSearch } from '@kobato/server/domains/analytics/admin-query'
import { actorOf } from '@kobato/server/domains/identity/types'
import {
  getEntityDetailForAdmin,
  getPostsSummaryForAdmin,
  listEntitiesForAdmin,
} from '@kobato/server/domains/publishing/admin-query'
import { assertPostAccess } from '@kobato/server/domains/publishing/policy'
import { toAdminPostDto } from '@kobato/server/domains/publishing/projection'
import {
  deleteEntityMetaForAdmin,
  listEntityRevisionsForAdminHandler,
  restoreEntityMetaForAdmin,
  saveEntityRevisionForAdmin,
  unpublishEntityMetaForAdmin,
  upsertEntityMetaForAdmin,
} from '@kobato/server/http/controllers/admin/content-mutation-handlers'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { contentWrite } from '@kobato/server/http/rpc-cache'

const impl = implementForAccess(adminPostsContract, 'author')

const list = impl.list.handler(({ input, context }) =>
  listEntitiesForAdmin(context.db, 'post', input, actorOf(context.viewer)),
)

const get = impl.get.handler(({ input, context }) =>
  getEntityDetailForAdmin(context.db, 'post', idFromString(input.id), actorOf(context.viewer)),
)

const upsertMeta = impl.upsertMeta
  .use(contentWrite)
  .handler(({ input, context }) => upsertEntityMetaForAdmin('post', input, context))

const deletePost = impl.delete
  .use(contentWrite)
  .handler(({ input, context }) => deleteEntityMetaForAdmin('post', input, context))

const restore = impl.restore
  .use(contentWrite)
  .handler(({ input, context }) => restoreEntityMetaForAdmin('post', input, context))

const unpublish = impl.unpublish
  .use(contentWrite)
  .handler(({ input, context }) => unpublishEntityMetaForAdmin('post', input, context))

const saveDraft = impl.saveDraft.handler(({ input, context }) =>
  saveEntityRevisionForAdmin('post', 'draft', input, context),
)

const publishLatest = impl.publishLatest
  .use(contentWrite)
  .handler(({ input, context }) => saveEntityRevisionForAdmin('post', 'publish', input, context))

const listRevisions = impl.listRevisions.handler(({ input, context }) =>
  listEntityRevisionsForAdminHandler('post', input, context),
)

const mySummary = impl.mySummary.handler(({ context }) => getPostsSummaryForAdmin(context.db, actorOf(context.viewer)))

const analytics = impl.analytics.handler(async ({ input, context }) => {
  const meta = findEntityMetaById(context.db, 'post', input.postId)
  assertPostAccess(meta, actorOf(context.viewer))
  const tags = await findTagNamesByPostId(context.db, input.postId)
  const post = toAdminPostDto(meta, { tags })
  const overview = await loadAnalyticsOverview(getAnalyticsReader(), {
    ...parseAnalyticsSearch(new URLSearchParams(input.search)),
    entityType: 'post',
    entityId: input.postId,
  })
  return { post, ...overview }
})

export const adminPostsRouter = impl.router({
  list,
  get,
  delete: deletePost,
  restore,
  unpublish,
  saveDraft,
  publishLatest,
  upsertMeta,
  listRevisions,
  mySummary,
  analytics,
})
