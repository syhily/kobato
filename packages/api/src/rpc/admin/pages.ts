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
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

const entityVerbs = contentEntityContract(
  {
    idInput: adminPageIdInput,
    unpublishOutput: adminPageUnpublishOutputDto,
    listRevisionsOutput: listPageRevisionsOutputDto,
  },
  'admin',
  'page',
)

export const adminPagesContract = {
  list: defineQuery({ access: 'admin' }).input(listPagesSchema).output(listPagesOutputDto),
  get: defineQuery({ access: 'admin' }).input(adminPageIdInput).output(adminPageDetailDto),
  delete: entityVerbs.delete,
  restore: entityVerbs.restore,
  unpublish: entityVerbs.unpublish,
  ...revisionContract('admin', 'page'),
  upsertMeta: defineMutation({ access: 'admin' })
    .input(upsertPageMetaSchema)
    .output(adminPageUpsertMetaOutputDto)
    .meta(
      auditMeta(upsertPageMetaSchema, adminPageUpsertMetaOutputDto, {
        resourceType: 'page',
        action: (input) => (input.id === undefined ? 'page_created' : 'page_meta_updated'),
        resourceId: (_input, output) => output.page.id,
      }),
    ),
  listRevisions: entityVerbs.listRevisions,
}
