import {
  adminTagsListInput,
  adminTagsListOutputDto,
  adminTagIdInput,
  adminTagUpsertInput,
  adminTagUpsertOutputDto,
} from '../../contracts/admin/tags'
import { voidOutput } from '../../contracts/primitives'
import { defineMutation, defineQuery } from '../define-procedure'

export const adminTagsContract = {
  list: defineQuery().input(adminTagsListInput).output(adminTagsListOutputDto),
  upsert: defineMutation().input(adminTagUpsertInput).output(adminTagUpsertOutputDto),
  delete: defineMutation().input(adminTagIdInput).output(voidOutput),
}
