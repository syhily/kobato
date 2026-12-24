import {
  adminUpdateApplyInput,
  adminUpdateApplyOutputDto,
  adminUpdateCheckInput,
  adminUpdateStatusInput,
  updateCheckResultDto,
  updateJobStatusDto,
} from '@kobato/api/contracts/admin/update'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminUpdateContract = {
  check: defineQuery({ access: 'admin' }).input(adminUpdateCheckInput).output(updateCheckResultDto),
  start: defineMutation({ access: 'admin' }).input(adminUpdateApplyInput).output(adminUpdateApplyOutputDto),
  status: defineQuery({ access: 'admin' }).input(adminUpdateStatusInput).output(updateJobStatusDto),
}
