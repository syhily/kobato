import { idFromString } from '@kobato/api/floor/utils/id'
import { adminPostsContract } from '@kobato/api/rpc/admin/posts'
import { getAnalyticsReader } from '@kobato/server/bootstrap/analytics-lifecycle'
import { loadAnalyticsOverview } from '@kobato/server/domains/analytics/services/queries'
import { parseAnalyticsSearch } from '@kobato/server/domains/analytics/services/query-input'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/services/record'
import { metaDateFromWire, metaWriteInputFromWire } from '@kobato/server/domains/content/schemas/meta-fields'
import {
  assertOwnPostOr404,
  postLifecycleAdapter,
  postMutations,
  toAdminPostDto,
} from '@kobato/server/domains/posts/descriptor'
import {
  getPostDetailForAdmin,
  getPostsSummaryForAdmin,
  postAdminQuery,
  listPostsForAdmin,
} from '@kobato/server/domains/posts/services/admin-query'
import { findPostMetaById } from '@kobato/server/domains/posts/services/single'
import { listTagNamesForPost } from '@kobato/server/domains/posts/services/taxonomy'
import { makeContentEntityVerbs } from '@kobato/server/http/controllers/admin/content-shared'
import { makeRevisionRouter } from '@kobato/server/http/controllers/admin/revision-shared'
import { implementAuthor } from '@kobato/server/http/orpc-base'
import { CONTENT_CACHE_TAG, rpcCacheContext } from '@kobato/server/http/rpc-cache'
import { revalidate } from '@orpc/experimental-cache'

const impl = implementAuthor(adminPostsContract)

const list = impl.list.handler(({ input, context }) => listPostsForAdmin(context.db, input, context.viewer))

const get = impl.get.handler(({ input, context }) =>
  getPostDetailForAdmin(context.db, idFromString(input.id), context.viewer),
)

const verbs = makeContentEntityVerbs({
  mutations: postMutations,
  listRevisionsForAdmin: postAdminQuery.listRevisionsForAdmin,
  passViewer: true,
  projectUnpublish: (post) => ({ post }),
})

const remove = impl.delete
  .use(rpcCacheContext)
  .use(revalidate({ tags: [CONTENT_CACHE_TAG] }))
  .handler(verbs.delete)

const restore = impl.restore
  .use(rpcCacheContext)
  .use(revalidate({ tags: [CONTENT_CACHE_TAG] }))
  .handler(verbs.restore)

const unpublish = impl.unpublish
  .use(rpcCacheContext)
  .use(revalidate({ tags: [CONTENT_CACHE_TAG] }))
  .handler(verbs.unpublish)

const { saveDraft, publishLatest } = makeRevisionRouter({
  impl,
  adapter: postLifecycleAdapter,
  audit: {
    resourceType: 'post',
    draftSavedAction: 'post_draft_saved',
    publishedAction: 'post_published',
  },
  passViewerToSaveBody: true,
})

const upsertMeta = impl.upsertMeta
  .use(rpcCacheContext)
  .use(revalidate({ tags: [CONTENT_CACHE_TAG] }))
  .handler(async ({ input, context }) => {
    const meta = {
      ...metaWriteInputFromWire(input),
      visible: input.visible,
      categoryId: input.categoryId,
      tags: input.tags,
      alias: input.alias,
      pinnedAt: metaDateFromWire(input.pinnedAt),
    }
    const sessionUserId = idFromString(context.viewer.id)
    const post =
      input.id === undefined
        ? await postMutations.create(context.db, meta, sessionUserId, context.viewer)
        : await postMutations.update(context.db, { ...meta, id: idFromString(input.id) }, context.viewer)
    recordAuditEventFromContext(context, {
      action: input.id === undefined ? 'post_created' : 'post_meta_updated',
      resourceType: 'post',
      resourceId: post.id,
    })
    return { post }
  })

const listRevisions = impl.listRevisions.handler(verbs.listRevisions)

const mySummary = impl.mySummary.handler(({ context }) =>
  getPostsSummaryForAdmin(context.db, idFromString(context.viewer.id)),
)

const analytics = impl.analytics.handler(async ({ input, context }) => {
  const meta = findPostMetaById(context.db, input.postId)
  assertOwnPostOr404(meta, context.viewer)
  const tags = await listTagNamesForPost(context.db, input.postId)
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
  delete: remove,
  restore,
  unpublish,
  saveDraft,
  publishLatest,
  upsertMeta,
  listRevisions,
  mySummary,
  analytics,
})
