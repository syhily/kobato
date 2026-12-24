import { adminPostAnalyticsInputSchema, adminPostAnalyticsOutputSchema } from '@kobato/api/contracts/admin/analytics'
import {
  adminPostsMySummaryOutputSchema,
  adminPostDetailDto,
  adminPostIdInput,
  adminPostUnpublishOutputDto,
  adminPostUpsertMetaOutputDto,
  listPostRevisionsOutputDto,
  listPostsOutputDto,
  listPostsSchema,
  upsertPostMetaSchema,
} from '@kobato/api/contracts/admin/posts'
import { contentEntityContract } from '@kobato/api/rpc/admin/content-entity'
import { revisionContract } from '@kobato/api/rpc/admin/revision'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

const entityVerbs = contentEntityContract(
  {
    idInput: adminPostIdInput,
    unpublishOutput: adminPostUnpublishOutputDto,
    listRevisionsOutput: listPostRevisionsOutputDto,
  },
  'author',
)

export const adminPostsContract = {
  list: defineQuery({ access: 'author' }).input(listPostsSchema).output(listPostsOutputDto),
  get: defineQuery({ access: 'author' }).input(adminPostIdInput).output(adminPostDetailDto),
  delete: entityVerbs.delete,
  restore: entityVerbs.restore,
  unpublish: entityVerbs.unpublish,
  ...revisionContract('author'),
  upsertMeta: defineMutation({ access: 'author' }).input(upsertPostMetaSchema).output(adminPostUpsertMetaOutputDto),
  listRevisions: entityVerbs.listRevisions,
  mySummary: defineQuery({ access: 'author' }).output(adminPostsMySummaryOutputSchema),
  analytics: defineQuery({ access: 'author' })
    .input(adminPostAnalyticsInputSchema)
    .output(adminPostAnalyticsOutputSchema),
}
