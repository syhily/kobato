import {
  adminUpdateApplyInput,
  adminUpdateApplyOutputDto,
  adminUpdateCheckInput,
  adminUpdateStatusInput,
  updateCheckResultDto,
  updateJobStatusDto,
} from '../../contracts/admin/update'
import { defineMutation, defineQuery } from '../define-procedure'

export const adminUpdateContract = {
  check: defineQuery().input(adminUpdateCheckInput).output(updateCheckResultDto),
  start: defineMutation().input(adminUpdateApplyInput).output(adminUpdateApplyOutputDto),
  status: defineQuery().input(adminUpdateStatusInput).output(updateJobStatusDto),
}
