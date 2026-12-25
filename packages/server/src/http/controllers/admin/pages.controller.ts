import { idFromString } from '@kobato/api/floor/utils/id'
import { adminPagesContract } from '@kobato/api/rpc/admin/pages'
import { actorOf } from '@kobato/server/domains/identity/types'
import { getEntityDetailForAdmin, listEntitiesForAdmin } from '@kobato/server/domains/publishing/admin-query'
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

const impl = implementForAccess(adminPagesContract, 'admin')

const list = impl.list.handler(({ input, context }) =>
  listEntitiesForAdmin(context.db, 'page', input, actorOf(context.viewer)),
)

const get = impl.get.handler(({ input, context }) =>
  getEntityDetailForAdmin(context.db, 'page', idFromString(input.id), actorOf(context.viewer)),
)

const upsertMeta = impl.upsertMeta
  .use(contentWrite)
  .handler(({ input, context }) => upsertEntityMetaForAdmin('page', input, context))

const deletePage = impl.delete
  .use(contentWrite)
  .handler(({ input, context }) => deleteEntityMetaForAdmin('page', input, context))

const restore = impl.restore
  .use(contentWrite)
  .handler(({ input, context }) => restoreEntityMetaForAdmin('page', input, context))

const unpublish = impl.unpublish
  .use(contentWrite)
  .handler(({ input, context }) => unpublishEntityMetaForAdmin('page', input, context))

const saveDraft = impl.saveDraft.handler(({ input, context }) =>
  saveEntityRevisionForAdmin('page', 'draft', input, context),
)

const publishLatest = impl.publishLatest
  .use(contentWrite)
  .handler(({ input, context }) => saveEntityRevisionForAdmin('page', 'publish', input, context))

const listRevisions = impl.listRevisions.handler(({ input, context }) =>
  listEntityRevisionsForAdminHandler('page', input, context),
)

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
