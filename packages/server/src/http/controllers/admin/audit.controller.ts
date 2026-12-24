import { adminAuditContract } from '@kobato/api/rpc/admin/audit'
import { exportAuditLogCsv, listAuditLogActors, listAuditLogPage } from '@kobato/server/domains/audit/services/query'
import { implementAdmin } from '@kobato/server/http/orpc-base'

const impl = implementAdmin(adminAuditContract)

const list = impl.list.handler(({ input, context }) => listAuditLogPage(context.db, input))

const exportCsv = impl.exportCsv.handler(({ input, context }) => exportAuditLogCsv(context.db, input))

const actors = impl.actors.handler(({ context }) => listAuditLogActors(context.db))

export const auditLogRouter = impl.router({
  list,
  exportCsv,
  actors,
})
