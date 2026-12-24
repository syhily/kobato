import { adminUpdateContract } from '@kobato/api/rpc/admin/update'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import { getUpdateJobStatus } from '@kobato/server/domains/update/job'
import { applyUpdate, checkForUpdate } from '@kobato/server/domains/update/service'
import { implementForAccess } from '@kobato/server/http/orpc-base'

const impl = implementForAccess(adminUpdateContract, 'admin')

const check = impl.check.handler(() => checkForUpdate())

const start = impl.start.handler(async ({ context }) => {
  const result = await applyUpdate()
  recordAuditEventFromContext(context, {
    action: 'system_updated',
    resourceType: 'system',
    details: { fromVersion: result.fromVersion, toVersion: result.toVersion },
  })
  return result
})

const status = impl.status.handler(({ context }) => getUpdateJobStatus(context.localization.locale))

export const adminUpdateRouter = impl.router({ check, start, status })
