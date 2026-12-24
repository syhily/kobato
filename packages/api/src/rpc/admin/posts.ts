import { adminPostAnalyticsInputSchema, adminPostAnalyticsOutputSchema } from '../../contracts/admin/analytics'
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
} from '../../contracts/admin/posts'
import { defineMutation, defineQuery } from '../define-procedure'
import { contentEntityContract } from './content-entity'
import { revisionContract } from './revision'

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
