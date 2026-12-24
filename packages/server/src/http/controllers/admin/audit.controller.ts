import { adminAuditContract } from '@kobato/api/rpc/admin/audit'
import { exportAuditLogCsv, listAuditLogActors, listAuditLogPage } from '@kobato/server/domains/audit/query'
import { implementForAccess } from '@kobato/server/http/orpc-base'

const impl = implementForAccess(adminAuditContract, 'admin')

const list = impl.list.handler(({ input, context }) => listAuditLogPage(context.db, input, context.settings))

const exportCsv = impl.exportCsv.handler(({ input, context }) => exportAuditLogCsv(context.db, input, context.settings))

const actors = impl.actors.handler(({ context }) => listAuditLogActors(context.db))

export const auditLogRouter = impl.router({
  list,
  exportCsv,
  actors,
})
