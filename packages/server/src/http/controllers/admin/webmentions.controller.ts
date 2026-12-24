import { adminWebmentionsContract } from '@kobato/api/rpc/admin/webmentions'

import { recordAuditEventFromContext } from '../../../domains/audit/services/record'
import { asAdminWebmentionWire } from '../../../domains/webmentions/projection'
import { reverifyWebmention } from '../../../domains/webmentions/reverify'
import {
  approveWebmention,
  listAdminWebmentionOutbox,
  listAdminWebmentions,
  pendingWebmentionCount,
  rejectWebmention,
} from '../../../domains/webmentions/service'
import { implementAdmin } from '../../orpc-base'

const impl = implementAdmin(adminWebmentionsContract)

const loadAll = impl.loadAll.handler(async ({ input, context }) => {
  return listAdminWebmentions(context.db, input)
})

const approve = impl.approve.handler(async ({ input, context }) => {
  await approveWebmention(context.db, input.id)
  recordAuditEventFromContext(context, {
    action: 'webmention_approved',
    resourceType: 'webmention',
    resourceId: input.id,
  })
})

const reject = impl.reject.handler(async ({ input, context }) => {
  await rejectWebmention(context.db, input.id)
  recordAuditEventFromContext(context, {
    action: 'webmention_rejected',
    resourceType: 'webmention',
    resourceId: input.id,
  })
})

const reverify = impl.reverify.handler(async ({ input, context }) => {
  const row = await reverifyWebmention(context.db, input.id)
  recordAuditEventFromContext(context, {
    action: 'webmention_verified',
    resourceType: 'webmention',
    resourceId: input.id,
  })
  return asAdminWebmentionWire(row)
})

const outbox = impl.outbox.handler(async ({ input, context }) => {
  return listAdminWebmentionOutbox(context.db, input)
})

const pendingCount = impl.pendingCount.handler(({ context }) => pendingWebmentionCount(context.db))

export const adminWebmentionsRouter = impl.router({
  loadAll,
  approve,
  reject,
  reverify,
  outbox,
  pendingCount,
})
