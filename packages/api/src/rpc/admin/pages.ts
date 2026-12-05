import {
  adminPageDetailDto,
  adminPageIdInput,
  adminPageUnpublishOutputDto,
  adminPageUpsertMetaOutputDto,
  listPageRevisionsOutputDto,
  listPagesOutputDto,
  listPagesSchema,
  upsertPageMetaSchema,
} from '@kobato/api/contracts/admin/pages'
import { contentEntityContract } from '@kobato/api/rpc/admin/content-entity'
import { revisionContract } from '@kobato/api/rpc/admin/revision'
import { defineProcedure } from '@kobato/api/rpc/define-procedure'

const entityVerbs = contentEntityContract('/admin/pages', {
  idInput: adminPageIdInput,
  unpublishOutput: adminPageUnpublishOutputDto,
  listRevisionsOutput: listPageRevisionsOutputDto,
})

export const adminPagesContract = {
  list: defineProcedure({ method: 'GET', path: '/admin/pages/list' }).input(listPagesSchema).output(listPagesOutputDto),
  get: defineProcedure({ method: 'GET', path: '/admin/pages/get' }).input(adminPageIdInput).output(adminPageDetailDto),
  delete: entityVerbs.delete,
  restore: entityVerbs.restore,
  unpublish: entityVerbs.unpublish,
  ...revisionContract('/admin/pages'),
  upsertMeta: defineProcedure({ method: 'POST', path: '/admin/pages/upsert-meta' })
    .input(upsertPageMetaSchema)
    .output(adminPageUpsertMetaOutputDto),
  listRevisions: entityVerbs.listRevisions,
}
