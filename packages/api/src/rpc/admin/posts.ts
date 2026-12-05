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
import { defineProcedure } from '@kobato/api/rpc/define-procedure'

const entityVerbs = contentEntityContract('/admin/posts', {
  idInput: adminPostIdInput,
  unpublishOutput: adminPostUnpublishOutputDto,
  listRevisionsOutput: listPostRevisionsOutputDto,
})

export const adminPostsContract = {
  list: defineProcedure({ method: 'GET', path: '/admin/posts/list' }).input(listPostsSchema).output(listPostsOutputDto),
  get: defineProcedure({ method: 'GET', path: '/admin/posts/get' }).input(adminPostIdInput).output(adminPostDetailDto),
  delete: entityVerbs.delete,
  restore: entityVerbs.restore,
  unpublish: entityVerbs.unpublish,
  ...revisionContract('/admin/posts'),
  upsertMeta: defineProcedure({ method: 'POST', path: '/admin/posts/upsert-meta' })
    .input(upsertPostMetaSchema)
    .output(adminPostUpsertMetaOutputDto),
  listRevisions: entityVerbs.listRevisions,
  mySummary: defineProcedure({ method: 'GET', path: '/admin/posts/my-summary' }).output(
    adminPostsMySummaryOutputSchema,
  ),
  analytics: defineProcedure({ method: 'GET', path: '/admin/posts/analytics' })
    .input(adminPostAnalyticsInputSchema)
    .output(adminPostAnalyticsOutputSchema),
}
