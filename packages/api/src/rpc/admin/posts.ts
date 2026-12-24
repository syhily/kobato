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

const entityVerbs = contentEntityContract({
  idInput: adminPostIdInput,
  unpublishOutput: adminPostUnpublishOutputDto,
  listRevisionsOutput: listPostRevisionsOutputDto,
})

export const adminPostsContract = {
  list: defineQuery().input(listPostsSchema).output(listPostsOutputDto),
  get: defineQuery().input(adminPostIdInput).output(adminPostDetailDto),
  delete: entityVerbs.delete,
  restore: entityVerbs.restore,
  unpublish: entityVerbs.unpublish,
  ...revisionContract(),
  upsertMeta: defineMutation().input(upsertPostMetaSchema).output(adminPostUpsertMetaOutputDto),
  listRevisions: entityVerbs.listRevisions,
  mySummary: defineQuery().output(adminPostsMySummaryOutputSchema),
  analytics: defineQuery().input(adminPostAnalyticsInputSchema).output(adminPostAnalyticsOutputSchema),
}
