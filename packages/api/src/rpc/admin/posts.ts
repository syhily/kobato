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
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

const entityVerbs = contentEntityContract(
  {
    idInput: adminPostIdInput,
    unpublishOutput: adminPostUnpublishOutputDto,
    listRevisionsOutput: listPostRevisionsOutputDto,
  },
  'author',
  'post',
)

export const adminPostsContract = {
  list: defineQuery({ access: 'author' }).input(listPostsSchema).output(listPostsOutputDto),
  get: defineQuery({ access: 'author' }).input(adminPostIdInput).output(adminPostDetailDto),
  delete: entityVerbs.delete,
  restore: entityVerbs.restore,
  unpublish: entityVerbs.unpublish,
  ...revisionContract('author', 'post'),
  upsertMeta: defineMutation({ access: 'author' })
    .input(upsertPostMetaSchema)
    .output(adminPostUpsertMetaOutputDto)
    .meta(
      auditMeta(upsertPostMetaSchema, adminPostUpsertMetaOutputDto, {
        resourceType: 'post',
        action: (input) => (input.id === undefined ? 'post_created' : 'post_meta_updated'),
        resourceId: (_input, output) => output.post.id,
      }),
    ),
  listRevisions: entityVerbs.listRevisions,
  mySummary: defineQuery({ access: 'author' }).output(adminPostsMySummaryOutputSchema),
  analytics: defineQuery({ access: 'author' })
    .input(adminPostAnalyticsInputSchema)
    .output(adminPostAnalyticsOutputSchema),
}
