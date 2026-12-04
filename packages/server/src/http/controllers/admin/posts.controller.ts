import { idFromString } from '@kobato/api/floor/utils/id'
import { adminPostsContract } from '@kobato/api/rpc/admin/posts'
import { getAnalyticsReader } from '@kobato/server/bootstrap/analytics-lifecycle'
import { loadAnalyticsOverview } from '@kobato/server/domains/analytics/services/overview'
import { parseAnalyticsSearch } from '@kobato/server/domains/analytics/services/query-input'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/services/record'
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
import { makeRevisionRouter } from '@kobato/server/http/controllers/admin/revision-shared'
import { implementAuthor, localizedOrpcError } from '@kobato/server/http/orpc-base'
import { formatWarningDescriptors } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'

const impl = implementAuthor(adminPostsContract)

const list = impl.list.handler(({ input, context }) => listPostsForAdmin(context.db, input, context.viewer))

const get = impl.get.handler(({ input, context }) =>
  getPostDetailForAdmin(context.db, idFromString(input.id), context.viewer),
)

const remove = impl.delete.handler(async ({ input, context }) => {
  const result = await postMutations.remove(context.db, idFromString(input.id), context.viewer)
  if (!result.deleted) {
    throw localizedOrpcError(context, 'NOT_FOUND', 'content.error.entityNotFound', { entity: 'post' })
  }
  recordAuditEventFromContext(context, {
    action: 'post_deleted',
    resourceType: 'post',
    resourceId: input.id,
  })
})

const restore = impl.restore.handler(async ({ input, context }) => {
  const result = await postMutations.restore(context.db, idFromString(input.id), context.viewer)
  if (!result.restored) {
    throw localizedOrpcError(context, 'NOT_FOUND', 'content.error.entityNotDeleted', { entity: 'post' })
  }
  recordAuditEventFromContext(context, {
    action: 'post_restored',
    resourceType: 'post',
    resourceId: input.id,
  })
  return {
    success: true,
    warning: formatWarningDescriptors(
      result.warningDescriptors ?? [],
      createServerTranslator(context.localization.locale),
    ),
  }
})

const unpublish = impl.unpublish.handler(async ({ input, context }) => {
  const post = await postMutations.unpublish(context.db, idFromString(input.id), context.viewer)
  recordAuditEventFromContext(context, {
    action: 'post_unpublished',
    resourceType: 'post',
    resourceId: input.id,
  })
  return { post }
})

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

const upsertMeta = impl.upsertMeta.handler(async ({ input, context }) => {
  const meta = {
    slug: input.slug,
    title: input.title,
    summary: input.summary,
    cover: input.cover,
    og: input.og,
    published: input.published,
    commentsEnabled: input.commentsEnabled,
    webmentionsEnabled: input.webmentionsEnabled,
    showToc: input.showToc,
    showUpdated: input.showUpdated,
    contentLanguage: input.contentLanguage,
    visible: input.visible,
    categoryId: input.categoryId,
    tags: input.tags,
    alias: input.alias,
    pinnedAt: input.pinnedAt === undefined || input.pinnedAt === null ? input.pinnedAt : new Date(input.pinnedAt),
    publishedAt:
      input.publishedAt === undefined || input.publishedAt === null ? input.publishedAt : new Date(input.publishedAt),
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

const listRevisions = impl.listRevisions.handler(async ({ input, context }) => {
  const revisions = await postAdminQuery.listRevisionsForAdmin(context.db, idFromString(input.id), context.viewer)
  return { revisions }
})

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
