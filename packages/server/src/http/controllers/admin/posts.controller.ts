import type { AdminPostDto } from '@kobato/api/contracts/admin/posts'

import { idFromString } from '@kobato/api/floor/utils/id'
import { adminPostsContract } from '@kobato/api/rpc/admin/posts'
import { findEntityMetaById } from '@kobato/db/sqlite/operations/content/entity-meta'
import { findTagNamesByPostId as listTagNamesForPost } from '@kobato/db/sqlite/operations/taxonomy/tag'
import { getAnalyticsReader } from '@kobato/server/bootstrap/analytics-lifecycle'
import { loadAnalyticsOverview } from '@kobato/server/domains/analytics/services/queries'
import { parseAnalyticsSearch } from '@kobato/server/domains/analytics/services/query-input'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/services/record'
import { CONTENT_AUDIT_ACTIONS } from '@kobato/server/domains/content/audit'
import { metaDateFromWire, metaWriteInputFromWire } from '@kobato/server/domains/content/schemas/meta-fields'
import {
  getPostDetailForAdmin,
  getPostsSummaryForAdmin,
  listPostRevisionsForAdmin,
  listPostsForAdmin,
} from '@kobato/server/domains/posts/admin-query'
import {
  assertOwnPostOr404,
  createPostMeta,
  deletePostMeta,
  restorePostMeta,
  savePostBody,
  unpublishPostMeta,
  updatePostMeta,
} from '@kobato/server/domains/posts/mutations'
import { toAdminPostDto } from '@kobato/server/domains/posts/projection'
import { runRevisionSave } from '@kobato/server/http/controllers/admin/revision-save'
import { implementAuthor, localizedOrpcError } from '@kobato/server/http/orpc-base'
import { contentWrite } from '@kobato/server/http/rpc-cache'
import { formatWarningDescriptors } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'

const impl = implementAuthor(adminPostsContract)
const actions = CONTENT_AUDIT_ACTIONS.post

const list = impl.list.handler(({ input, context }) => listPostsForAdmin(context.db, input, context.viewer))

const get = impl.get.handler(({ input, context }) =>
  getPostDetailForAdmin(context.db, idFromString(input.id), context.viewer),
)

function projectPost(post: AdminPostDto): { post: AdminPostDto } {
  return { post }
}

const upsertMeta = impl.upsertMeta.use(contentWrite).handler(async ({ input, context }) => {
  const meta = {
    ...metaWriteInputFromWire(input),
    visible: input.visible,
    categoryId: input.categoryId,
    tags: input.tags,
    alias: input.alias,
    pinnedAt: metaDateFromWire(input.pinnedAt),
  }
  const dto =
    input.id === undefined
      ? await createPostMeta(context.db, meta, idFromString(context.viewer.id), context.viewer)
      : await updatePostMeta(context.db, { ...meta, id: idFromString(input.id) }, context.viewer)
  recordAuditEventFromContext(context, {
    action: input.id === undefined ? actions.created : actions.metaUpdated,
    resourceType: 'post',
    resourceId: dto.id,
  })
  return projectPost(dto)
})

const deletePost = impl.delete.use(contentWrite).handler(async ({ context, input }) => {
  const result = await deletePostMeta(context.db, idFromString(input.id), context.viewer)
  if (!result.deleted) {
    throw localizedOrpcError(context, 'NOT_FOUND', 'content.error.entityNotFound', { entity: 'post' })
  }
  recordAuditEventFromContext(context, { action: actions.deleted, resourceType: 'post', resourceId: input.id })
})

const restore = impl.restore.use(contentWrite).handler(async ({ context, input }) => {
  const result = await restorePostMeta(context.db, idFromString(input.id), context.viewer)
  if (!result.restored) {
    throw localizedOrpcError(context, 'NOT_FOUND', 'content.error.entityNotDeleted', { entity: 'post' })
  }
  recordAuditEventFromContext(context, { action: actions.restored, resourceType: 'post', resourceId: input.id })
  return {
    success: true,
    warning: formatWarningDescriptors(
      result.warningDescriptors ?? [],
      createServerTranslator(context.localization.locale),
    ),
  }
})

const unpublish = impl.unpublish.use(contentWrite).handler(async ({ context, input }) => {
  const { dto, unpublished } = await unpublishPostMeta(context.db, idFromString(input.id), context.viewer)
  if (unpublished) {
    recordAuditEventFromContext(context, { action: actions.unpublished, resourceType: 'post', resourceId: input.id })
  }
  return projectPost(dto)
})

const saveDraft = impl.saveDraft.handler(({ input, context }) =>
  runRevisionSave(context, {
    input,
    mode: 'draft',
    viewer: context.viewer,
    auditAction: 'post_draft_saved',
    resourceType: 'post',
    save: savePostBody,
  }),
)

const publishLatest = impl.publishLatest.use(contentWrite).handler(({ input, context }) =>
  runRevisionSave(context, {
    input,
    mode: 'publish',
    viewer: context.viewer,
    auditAction: 'post_published',
    resourceType: 'post',
    save: savePostBody,
  }),
)

const listRevisions = impl.listRevisions.handler(async ({ context, input }) => ({
  revisions: await listPostRevisionsForAdmin(context.db, idFromString(input.id), context.viewer),
}))

const mySummary = impl.mySummary.handler(({ context }) =>
  getPostsSummaryForAdmin(context.db, idFromString(context.viewer.id)),
)

const analytics = impl.analytics.handler(async ({ input, context }) => {
  const meta = findEntityMetaById(context.db, 'post', input.postId)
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
