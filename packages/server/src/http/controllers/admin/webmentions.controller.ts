import { adminWebmentionsContract } from '@kobato/api/rpc/admin/webmentions'
import { countWebmentions } from '@kobato/db/sqlite/operations/engagement/webmention'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import { asAdminWebmentionWire } from '@kobato/server/domains/engagement/webmentions/projection'
import { reverifyWebmention } from '@kobato/server/domains/engagement/webmentions/reverify'
import {
  approveWebmention,
  listAdminWebmentionOutbox,
  listAdminWebmentions,
  rejectWebmention,
} from '@kobato/server/domains/engagement/webmentions/service'
import { implementForAccess } from '@kobato/server/http/orpc-base'

const impl = implementForAccess(adminWebmentionsContract, 'admin')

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
  const row = await reverifyWebmention(context.db, input.id, context.settings?.siteIdentity?.website ?? '')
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

const pendingCount = impl.pendingCount.handler(async ({ context }) => countWebmentions(context.db, 'pending'))

export const adminWebmentionsRouter = impl.router({
  loadAll,
  approve,
  reject,
  reverify,
  outbox,
  pendingCount,
})
