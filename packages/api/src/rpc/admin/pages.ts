import {
  adminPageDetailDto,
  adminPageIdInput,
  adminPageUnpublishOutputDto,
  adminPageUpsertMetaOutputDto,
  listPageRevisionsOutputDto,
  listPagesOutputDto,
  listPagesSchema,
  upsertPageMetaSchema,
} from '../../contracts/admin/pages'
import { defineProcedure } from '../define-procedure'
import { contentEntityContract } from './content-entity'
import { revisionContract } from './revision'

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
