import type { UpsertPageMetaInput } from '@kobato/api/contracts/admin/pages'

import { idFromString } from '@kobato/api/floor/utils/id'
import { adminPagesContract } from '@kobato/api/rpc/admin/pages'

import { metaWriteInputFromWire } from '../../../domains/content/schemas/meta-fields'
import { pageLifecycleAdapter, pageMutations } from '../../../domains/pages/descriptor'
import { getPageDetailForAdmin, listPagesForAdmin, pageAdminQuery } from '../../../domains/pages/services/admin-query'
import { implementAdmin } from '../../orpc-base'
import { contentWrite } from '../../rpc-cache'
import { makeContentEntityVerbs } from './content-shared'
import { makeRevisionRouter } from './revision-shared'

const impl = implementAdmin(adminPagesContract)

const list = impl.list.handler(({ input, context }) => listPagesForAdmin(context.db, input))

const get = impl.get.handler(({ input, context }) => getPageDetailForAdmin(context.db, idFromString(input.id)))

const verbs = makeContentEntityVerbs({
  mutations: pageMutations,
  listRevisionsForAdmin: pageAdminQuery.listRevisionsForAdmin,
  passViewer: false,
  project: (page) => ({ page }),
  metaFromWire: (input: UpsertPageMetaInput) => ({
    ...metaWriteInputFromWire(input),
    showFriends: input.showFriends,
  }),
})

const remove = impl.delete.use(contentWrite).handler(verbs.delete)

const restore = impl.restore.use(contentWrite).handler(verbs.restore)

const unpublish = impl.unpublish.use(contentWrite).handler(verbs.unpublish)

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

const upsertMeta = impl.upsertMeta.use(contentWrite).handler(verbs.upsertMeta)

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
