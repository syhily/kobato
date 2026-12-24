import { adminUpdateContract } from '@kobato/api/rpc/admin/update'

import { recordAuditEventFromContext } from '../../../domains/audit/services/record'
import { getUpdateJobStatus } from '../../../domains/update/job'
import { applyUpdate, checkForUpdate } from '../../../domains/update/service'
import { implementAdmin } from '../../orpc-base'

const impl = implementAdmin(adminUpdateContract)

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
