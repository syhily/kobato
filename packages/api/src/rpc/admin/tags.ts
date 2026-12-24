import {
  adminTagsListInput,
  adminTagsListOutputDto,
  adminTagIdInput,
  adminTagUpsertInput,
  adminTagUpsertOutputDto,
} from '@kobato/api/contracts/admin/tags'
import { voidOutput } from '@kobato/api/contracts/primitives'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminTagsContract = {
  list: defineQuery({ access: 'author' }).input(adminTagsListInput).output(adminTagsListOutputDto),
  upsert: defineMutation({ access: 'author' }).input(adminTagUpsertInput).output(adminTagUpsertOutputDto),
  delete: defineMutation({ access: 'admin' }).input(adminTagIdInput).output(voidOutput),
}
