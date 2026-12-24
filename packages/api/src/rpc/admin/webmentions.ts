import {
  adminWebmentionsPendingCountOutputSchema,
  adminWebmentionDto,
  adminWebmentionIdInput,
  adminWebmentionListSchema,
  adminWebmentionOutboxListSchema,
  adminWebmentionOutboxOutputDto,
  adminWebmentionsLoadAllOutputDto,
} from '../../contracts/admin/webmentions'
import { voidOutput } from '../../contracts/primitives'
import { defineMutation, defineQuery } from '../define-procedure'

export const adminWebmentionsContract = {
  loadAll: defineQuery().input(adminWebmentionListSchema).output(adminWebmentionsLoadAllOutputDto),
  approve: defineMutation().input(adminWebmentionIdInput).output(voidOutput),
  reject: defineMutation().input(adminWebmentionIdInput).output(voidOutput),
  reverify: defineMutation().input(adminWebmentionIdInput).output(adminWebmentionDto),
  outbox: defineQuery().input(adminWebmentionOutboxListSchema).output(adminWebmentionOutboxOutputDto),
  pendingCount: defineQuery().output(adminWebmentionsPendingCountOutputSchema),
}
