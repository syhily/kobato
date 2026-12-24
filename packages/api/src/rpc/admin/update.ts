import {
  adminUpdateApplyInput,
  adminUpdateApplyOutputDto,
  adminUpdateCheckInput,
  adminUpdateStatusInput,
  updateCheckResultDto,
  updateJobStatusDto,
} from '@kobato/api/contracts/admin/update'
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminUpdateContract = {
  check: defineQuery({ access: 'admin' }).input(adminUpdateCheckInput).output(updateCheckResultDto),
  start: defineMutation({ access: 'admin' })
    .input(adminUpdateApplyInput)
    .output(adminUpdateApplyOutputDto)
    .meta(
      auditMeta(adminUpdateApplyInput, adminUpdateApplyOutputDto, {
        resourceType: 'system',
        action: 'system_updated',
        details: (_input, output) => ({ fromVersion: output.fromVersion, toVersion: output.toVersion }),
      }),
    ),
  status: defineQuery({ access: 'admin' }).input(adminUpdateStatusInput).output(updateJobStatusDto),
}
