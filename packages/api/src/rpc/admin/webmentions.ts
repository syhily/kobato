import {
  adminWebmentionsPendingCountOutputSchema,
  adminWebmentionDto,
  adminWebmentionIdInput,
  adminWebmentionListSchema,
  adminWebmentionOutboxListSchema,
  adminWebmentionOutboxOutputDto,
  adminWebmentionsLoadAllOutputDto,
} from '@kobato/api/contracts/admin/webmentions'
import { voidOutput } from '@kobato/api/contracts/primitives'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminWebmentionsContract = {
  loadAll: defineQuery({ access: 'admin' }).input(adminWebmentionListSchema).output(adminWebmentionsLoadAllOutputDto),
  approve: defineMutation({ access: 'admin' }).input(adminWebmentionIdInput).output(voidOutput),
  reject: defineMutation({ access: 'admin' }).input(adminWebmentionIdInput).output(voidOutput),
  reverify: defineMutation({ access: 'admin' }).input(adminWebmentionIdInput).output(adminWebmentionDto),
  outbox: defineQuery({ access: 'admin' })
    .input(adminWebmentionOutboxListSchema)
    .output(adminWebmentionOutboxOutputDto),
  pendingCount: defineQuery({ access: 'admin' }).output(adminWebmentionsPendingCountOutputSchema),
}
