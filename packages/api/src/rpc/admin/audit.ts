import {
  auditLogActorsOutput,
  auditLogExportInput,
  auditLogExportOutput,
  auditLogListInput,
  auditLogListOutput,
} from '@kobato/api/contracts/admin/audit'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminAuditContract = {
  list: defineQuery().input(auditLogListInput).output(auditLogListOutput),
  exportCsv: defineMutation().input(auditLogExportInput).output(auditLogExportOutput),
  actors: defineQuery().output(auditLogActorsOutput),
}
