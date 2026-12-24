import { adminUpdateContract } from '@kobato/api/rpc/admin/update'
import { getUpdateJobStatus } from '@kobato/server/domains/update/job'
import { applyUpdate, checkForUpdate } from '@kobato/server/domains/update/service'
import { implementForAccess } from '@kobato/server/http/orpc-base'

const impl = implementForAccess(adminUpdateContract, 'admin')

const check = impl.check.handler(() => checkForUpdate())

const start = impl.start.handler(async () => {
  const result = await applyUpdate()
  return result
})

const status = impl.status.handler(({ context }) => getUpdateJobStatus(context.localization.locale))

export const adminUpdateRouter = impl.router({ check, start, status })
