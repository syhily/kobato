import type { UpdateJob } from '@kobato/server/domains/update/job'
import type { UpdateService } from '@kobato/server/domains/update/service'

import { adminUpdateContract } from '@kobato/api/rpc/admin/update'
import { productionUpdateJob } from '@kobato/server/domains/update/job'
import { defaultUpdateService } from '@kobato/server/domains/update/service'
import { implementForAccess } from '@kobato/server/http/orpc-base'

export function createAdminUpdateRouter(deps: { service?: UpdateService; job?: UpdateJob } = {}) {
  const impl = implementForAccess(adminUpdateContract, 'admin')
  const service = deps.service ?? defaultUpdateService()
  const job = deps.job ?? productionUpdateJob

  const check = impl.check.handler(() => service.checkForUpdate())
  const start = impl.start.handler(() => service.applyUpdate())
  const status = impl.status.handler(({ context }) => job.statusFor(context.localization.locale))
  return impl.router({ check, start, status })
}

export const adminUpdateRouter = createAdminUpdateRouter()
