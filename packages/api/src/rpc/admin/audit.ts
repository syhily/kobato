import {
  auditLogActorsOutput,
  auditLogExportInput,
  auditLogExportOutput,
  auditLogListInput,
  auditLogListOutput,
} from '../../contracts/admin/audit'
import { defineMutation, defineQuery } from '../define-procedure'

export const adminAuditContract = {
  list: defineQuery().input(auditLogListInput).output(auditLogListOutput),
  exportCsv: defineMutation().input(auditLogExportInput).output(auditLogExportOutput),
  actors: defineQuery().output(auditLogActorsOutput),
}
