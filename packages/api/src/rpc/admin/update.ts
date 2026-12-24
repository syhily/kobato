import {
  adminUpdateApplyInput,
  adminUpdateApplyOutputDto,
  adminUpdateCheckInput,
  adminUpdateStatusInput,
  updateCheckResultDto,
  updateJobStatusDto,
} from '../../contracts/admin/update'
import { defineProcedure } from '../define-procedure'

export const adminUpdateContract = {
  check: defineProcedure({ method: 'GET', path: '/admin/update/check' })
    .input(adminUpdateCheckInput)
    .output(updateCheckResultDto),
  start: defineProcedure({ method: 'POST', path: '/admin/update/start' })
    .input(adminUpdateApplyInput)
    .output(adminUpdateApplyOutputDto),
  status: defineProcedure({ method: 'GET', path: '/admin/update/status' })
    .input(adminUpdateStatusInput)
    .output(updateJobStatusDto),
}
