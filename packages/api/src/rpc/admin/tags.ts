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
  list: defineQuery().input(adminTagsListInput).output(adminTagsListOutputDto),
  upsert: defineMutation().input(adminTagUpsertInput).output(adminTagUpsertOutputDto),
  delete: defineMutation().input(adminTagIdInput).output(voidOutput),
}
