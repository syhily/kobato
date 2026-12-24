import {
  adminTagsListInput,
  adminTagsListOutputDto,
  adminTagIdInput,
  adminTagUpsertInput,
  adminTagUpsertOutputDto,
} from '@kobato/api/contracts/admin/tags'
import { voidOutput } from '@kobato/api/contracts/primitives'
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminTagsContract = {
  list: defineQuery({ access: 'author' }).input(adminTagsListInput).output(adminTagsListOutputDto),
  upsert: defineMutation({ access: 'author' })
    .input(adminTagUpsertInput)
    .output(adminTagUpsertOutputDto)
    .meta(
      auditMeta(adminTagUpsertInput, adminTagUpsertOutputDto, {
        resourceType: 'tag',
        action: (input) => (input.id === undefined ? 'tag_created' : 'tag_updated'),
        resourceId: (_input, output) => output.tag.id,
      }),
    ),
  delete: defineMutation({ access: 'admin' })
    .input(adminTagIdInput)
    .output(voidOutput)
    .meta(
      auditMeta(adminTagIdInput, voidOutput, {
        resourceType: 'tag',
        action: 'tag_deleted',
        resourceId: (input) => input.id,
      }),
    ),
}
