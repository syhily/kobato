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
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

const entityVerbs = contentEntityContract(
  {
    idInput: adminPageIdInput,
    unpublishOutput: adminPageUnpublishOutputDto,
    listRevisionsOutput: listPageRevisionsOutputDto,
  },
  'admin',
)

export const adminPagesContract = {
  list: defineQuery({ access: 'admin' }).input(listPagesSchema).output(listPagesOutputDto),
  get: defineQuery({ access: 'admin' }).input(adminPageIdInput).output(adminPageDetailDto),
  delete: entityVerbs.delete,
  restore: entityVerbs.restore,
  unpublish: entityVerbs.unpublish,
  ...revisionContract('admin'),
  upsertMeta: defineMutation({ access: 'admin' }).input(upsertPageMetaSchema).output(adminPageUpsertMetaOutputDto),
  listRevisions: entityVerbs.listRevisions,
}
