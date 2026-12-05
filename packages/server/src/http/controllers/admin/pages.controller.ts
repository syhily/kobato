import { idFromString } from '@kobato/api/floor/utils/id'
import { adminPagesContract } from '@kobato/api/rpc/admin/pages'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/services/record'
import { metaWriteInputFromWire } from '@kobato/server/domains/content/schemas/meta-fields'
import { pageLifecycleAdapter, pageMutations } from '@kobato/server/domains/pages/descriptor'
import {
  getPageDetailForAdmin,
  listPagesForAdmin,
  pageAdminQuery,
} from '@kobato/server/domains/pages/services/admin-query'
import { makeContentEntityVerbs } from '@kobato/server/http/controllers/admin/content-shared'
import { makeRevisionRouter } from '@kobato/server/http/controllers/admin/revision-shared'
import { implementAdmin } from '@kobato/server/http/orpc-base'
import { CONTENT_CACHE_TAG, rpcCacheContext } from '@kobato/server/http/rpc-cache'
import { revalidate } from '@orpc/experimental-cache'

const impl = implementAdmin(adminPagesContract)

const list = impl.list.handler(({ input, context }) => listPagesForAdmin(context.db, input))

const get = impl.get.handler(({ input, context }) => getPageDetailForAdmin(context.db, idFromString(input.id)))

const verbs = makeContentEntityVerbs({
  mutations: pageMutations,
  listRevisionsForAdmin: pageAdminQuery.listRevisionsForAdmin,
  passViewer: false,
  projectUnpublish: (page) => ({ page }),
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
  adapter: pageLifecycleAdapter,
  audit: {
    resourceType: 'page',
    draftSavedAction: 'page_draft_saved',
    publishedAction: 'page_published',
  },
  passViewerToSaveBody: false,
})

const upsertMeta = impl.upsertMeta
  .use(rpcCacheContext)
  .use(revalidate({ tags: [CONTENT_CACHE_TAG] }))
  .handler(async ({ input, context }) => {
    const meta = {
      ...metaWriteInputFromWire(input),
      showFriends: input.showFriends,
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

const listRevisions = impl.listRevisions.handler(verbs.listRevisions)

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
