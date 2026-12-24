import type { UpsertPostMetaInput } from '@kobato/api/contracts/admin/posts'

import { idFromString } from '@kobato/api/floor/utils/id'
import { adminPostsContract } from '@kobato/api/rpc/admin/posts'

import { getAnalyticsReader } from '../../../bootstrap/analytics-lifecycle'
import { loadAnalyticsOverview } from '../../../domains/analytics/services/queries'
import { parseAnalyticsSearch } from '../../../domains/analytics/services/query-input'
import { metaDateFromWire, metaWriteInputFromWire } from '../../../domains/content/schemas/meta-fields'
import {
  assertOwnPostOr404,
  postLifecycleAdapter,
  postMutations,
  toAdminPostDto,
} from '../../../domains/posts/descriptor'
import {
  getPostDetailForAdmin,
  getPostsSummaryForAdmin,
  postAdminQuery,
  listPostsForAdmin,
} from '../../../domains/posts/services/admin-query'
import { findPostMetaById } from '../../../domains/posts/services/single'
import { listTagNamesForPost } from '../../../domains/posts/services/taxonomy'
import { implementAuthor } from '../../orpc-base'
import { contentWrite } from '../../rpc-cache'
import { makeContentEntityVerbs } from './content-shared'
import { makeRevisionRouter } from './revision-shared'

const impl = implementAuthor(adminPostsContract)

const list = impl.list.handler(({ input, context }) => listPostsForAdmin(context.db, input, context.viewer))

const get = impl.get.handler(({ input, context }) =>
  getPostDetailForAdmin(context.db, idFromString(input.id), context.viewer),
)

const verbs = makeContentEntityVerbs({
  mutations: postMutations,
  listRevisionsForAdmin: postAdminQuery.listRevisionsForAdmin,
  passViewer: true,
  project: (post) => ({ post }),
  metaFromWire: (input: UpsertPostMetaInput) => ({
    ...metaWriteInputFromWire(input),
    visible: input.visible,
    categoryId: input.categoryId,
    tags: input.tags,
    alias: input.alias,
    pinnedAt: metaDateFromWire(input.pinnedAt),
  }),
})

const remove = impl.delete.use(contentWrite).handler(verbs.delete)

const restore = impl.restore.use(contentWrite).handler(verbs.restore)

const unpublish = impl.unpublish.use(contentWrite).handler(verbs.unpublish)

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

const upsertMeta = impl.upsertMeta.use(contentWrite).handler(verbs.upsertMeta)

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
