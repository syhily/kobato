import { idFromString } from '@kobato/api/floor/utils/id'
import { adminPagesContract } from '@kobato/api/rpc/admin/pages'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/services/record'
import { pageLifecycleAdapter, pageMutations } from '@kobato/server/domains/pages/descriptor'
import {
  getPageDetailForAdmin,
  listPagesForAdmin,
  pageAdminQuery,
} from '@kobato/server/domains/pages/services/admin-query'
import { makeRevisionRouter } from '@kobato/server/http/controllers/admin/revision-shared'
import { implementAdmin, localizedOrpcError } from '@kobato/server/http/orpc-base'
import { formatWarningDescriptors } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'

const impl = implementAdmin(adminPagesContract)

const list = impl.list.handler(({ input, context }) => listPagesForAdmin(context.db, input))

const get = impl.get.handler(({ input, context }) => getPageDetailForAdmin(context.db, idFromString(input.id)))

const remove = impl.delete.handler(async ({ input, context }) => {
  const result = await pageMutations.remove(context.db, idFromString(input.id))
  if (!result.deleted) {
    throw localizedOrpcError(context, 'NOT_FOUND', 'content.error.entityNotFound', { entity: 'page' })
  }
  recordAuditEventFromContext(context, {
    action: 'page_deleted',
    resourceType: 'page',
    resourceId: input.id,
  })
})

const restore = impl.restore.handler(async ({ input, context }) => {
  const result = await pageMutations.restore(context.db, idFromString(input.id))
  if (!result.restored) {
    throw localizedOrpcError(context, 'NOT_FOUND', 'content.error.entityNotDeleted', { entity: 'page' })
  }
  recordAuditEventFromContext(context, {
    action: 'page_restored',
    resourceType: 'page',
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
  const page = await pageMutations.unpublish(context.db, idFromString(input.id))
  recordAuditEventFromContext(context, {
    action: 'page_unpublished',
    resourceType: 'page',
    resourceId: input.id,
  })
  return { page }
})

const { saveDraft, publishLatest } = makeRevisionRouter({
  impl,
  adapter: pageLifecycleAdapter,
  audit: {
    resourceType: 'page',
    draftSavedAction: 'page_draft_saved',
    publishedAction: 'page_published',
  },
  passViewerToSaveBody: false,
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
    showFriends: input.showFriends,
    publishedAt:
      input.publishedAt === undefined || input.publishedAt === null ? input.publishedAt : new Date(input.publishedAt),
  }
  const sessionUserId = idFromString(context.viewer.id)
  const page =
    input.id === undefined
      ? await pageMutations.create(context.db, meta, sessionUserId)
      : await pageMutations.update(context.db, { ...meta, id: idFromString(input.id) })
  recordAuditEventFromContext(context, {
    action: input.id === undefined ? 'page_created' : 'page_meta_updated',
    resourceType: 'page',
    resourceId: page.id,
  })
  return { page }
})

const listRevisions = impl.listRevisions.handler(async ({ input, context }) => {
  const revisions = await pageAdminQuery.listRevisionsForAdmin(context.db, idFromString(input.id))
  return { revisions }
})

export const adminPagesRouter = impl.router({
  list,
  get,
  delete: remove,
  restore,
  unpublish,
  saveDraft,
  publishLatest,
  upsertMeta,
  listRevisions,
})
