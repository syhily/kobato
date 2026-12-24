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
  check: defineQuery().input(adminUpdateCheckInput).output(updateCheckResultDto),
  start: defineMutation().input(adminUpdateApplyInput).output(adminUpdateApplyOutputDto),
  status: defineQuery().input(adminUpdateStatusInput).output(updateJobStatusDto),
}
