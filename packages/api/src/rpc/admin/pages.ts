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
import { defineMutation, defineQuery } from '../define-procedure'
import { contentEntityContract } from './content-entity'
import { revisionContract } from './revision'

const entityVerbs = contentEntityContract({
  idInput: adminPageIdInput,
  unpublishOutput: adminPageUnpublishOutputDto,
  listRevisionsOutput: listPageRevisionsOutputDto,
})

export const adminPagesContract = {
  list: defineQuery().input(listPagesSchema).output(listPagesOutputDto),
  get: defineQuery().input(adminPageIdInput).output(adminPageDetailDto),
  delete: entityVerbs.delete,
  restore: entityVerbs.restore,
  unpublish: entityVerbs.unpublish,
  ...revisionContract(),
  upsertMeta: defineMutation().input(upsertPageMetaSchema).output(adminPageUpsertMetaOutputDto),
  listRevisions: entityVerbs.listRevisions,
}
