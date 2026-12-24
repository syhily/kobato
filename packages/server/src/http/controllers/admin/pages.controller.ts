import { idFromString } from '@kobato/api/floor/utils/id'
import { adminPagesContract } from '@kobato/api/rpc/admin/pages'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import {
  getPageDetailForAdmin,
  listPageRevisionsForAdmin,
  listPagesForAdmin,
} from '@kobato/server/domains/publishing/admin-query'
import { CONTENT_AUDIT_ACTIONS } from '@kobato/server/domains/publishing/audit'
import { metaWriteInputFromWire } from '@kobato/server/domains/publishing/meta-fields'
import {
  createPageMeta,
  deletePageMeta,
  restorePageMeta,
  savePageBody,
  unpublishPageMeta,
  updatePageMeta,
} from '@kobato/server/domains/publishing/mutations'
import { runRevisionSave } from '@kobato/server/http/controllers/admin/revision-save'
import { implementForAccess, localizedOrpcError } from '@kobato/server/http/orpc-base'
import { contentWrite } from '@kobato/server/http/rpc-cache'
import { formatWarningDescriptors } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'

const impl = implementForAccess(adminPagesContract, 'admin')
const actions = CONTENT_AUDIT_ACTIONS.page

const list = impl.list.handler(({ input, context }) => listPagesForAdmin(context.db, input))

const get = impl.get.handler(({ input, context }) => getPageDetailForAdmin(context.db, idFromString(input.id)))

const upsertMeta = impl.upsertMeta.use(contentWrite).handler(async ({ input, context }) => {
  const meta = { ...metaWriteInputFromWire(input), showFriends: input.showFriends }
  const dto =
    input.id === undefined
      ? await createPageMeta(context.db, meta, idFromString(context.viewer.id), context.settings)
      : await updatePageMeta(context.db, { ...meta, id: idFromString(input.id) }, context.settings)
  recordAuditEventFromContext(context, {
    action: input.id === undefined ? actions.created : actions.metaUpdated,
    resourceType: 'page',
    resourceId: dto.id,
  })
  return { page: dto }
})

const deletePage = impl.delete.use(contentWrite).handler(async ({ context, input }) => {
  const result = await deletePageMeta(context.db, idFromString(input.id), context.settings)
  if (!result.deleted) {
    throw localizedOrpcError(context, 'NOT_FOUND', 'content.error.entityNotFound', { entity: 'page' })
  }
  recordAuditEventFromContext(context, { action: actions.deleted, resourceType: 'page', resourceId: input.id })
})

const restore = impl.restore.use(contentWrite).handler(async ({ context, input }) => {
  const result = await restorePageMeta(context.db, idFromString(input.id))
  if (!result.restored) {
    throw localizedOrpcError(context, 'NOT_FOUND', 'content.error.entityNotDeleted', { entity: 'page' })
  }
  recordAuditEventFromContext(context, { action: actions.restored, resourceType: 'page', resourceId: input.id })
  return {
    success: true,
    warning: formatWarningDescriptors(
      result.warningDescriptors ?? [],
      createServerTranslator(context.localization.locale),
    ),
  }
})

const unpublish = impl.unpublish.use(contentWrite).handler(async ({ context, input }) => {
  const { dto, unpublished } = await unpublishPageMeta(context.db, idFromString(input.id), context.settings)
  if (unpublished) {
    recordAuditEventFromContext(context, { action: actions.unpublished, resourceType: 'page', resourceId: input.id })
  }
  return { page: dto }
})

const saveDraft = impl.saveDraft.handler(({ input, context }) =>
  runRevisionSave(context, {
    input,
    mode: 'draft',
    auditAction: 'page_draft_saved',
    resourceType: 'page',
    save: savePageBody,
  }),
)

const publishLatest = impl.publishLatest.use(contentWrite).handler(({ input, context }) =>
  runRevisionSave(context, {
    input,
    mode: 'publish',
    auditAction: 'page_published',
    resourceType: 'page',
    save: savePageBody,
  }),
)

const listRevisions = impl.listRevisions.handler(async ({ context, input }) => ({
  revisions: await listPageRevisionsForAdmin(context.db, idFromString(input.id)),
}))

export const adminPagesRouter = impl.router({
  list,
  get,
  delete: deletePage,
  restore,
  unpublish,
  saveDraft,
  publishLatest,
  upsertMeta,
  listRevisions,
})
