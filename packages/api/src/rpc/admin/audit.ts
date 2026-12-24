import {
  auditLogActorsOutput,
  auditLogExportInput,
  auditLogExportOutput,
  auditLogListInput,
  auditLogListOutput,
} from '@kobato/api/contracts/admin/audit'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminAuditContract = {
  list: defineQuery({ access: 'admin' }).input(auditLogListInput).output(auditLogListOutput),
  exportCsv: defineMutation({ access: 'admin' }).input(auditLogExportInput).output(auditLogExportOutput),
  actors: defineQuery({ access: 'admin' }).output(auditLogActorsOutput),
}
