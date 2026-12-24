import { idFromString } from '@kobato/api/floor/utils/id'
import { adminNotificationsContract } from '@kobato/api/rpc/admin/notifications'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import { recallMessage, sendBroadcast, sendDirectMessage } from '@kobato/server/domains/notifications/service'
import { implementForAccess } from '@kobato/server/http/orpc-base'

const impl = implementForAccess(adminNotificationsContract, 'admin')

const sendDirect = impl.sendDirect.handler(({ input, context }) => {
  const row = sendDirectMessage(
    context.db,
    idFromString(context.viewer.id),
    idFromString(input.userId),
    {
      title: input.title,
      body: input.body,
    },
    context.settings,
  )
  recordAuditEventFromContext(context, {
    action: 'notification_direct_created',
    resourceType: 'notification',
    resourceId: String(row.id),
  })
  return { id: String(row.id) }
})

const sendBroadcastProc = impl.sendBroadcast.handler(({ input, context }) => {
  const row = sendBroadcast(context.db, idFromString(context.viewer.id), {
    title: input.title,
    body: input.body,
    replyable: input.replyable,
  })
  recordAuditEventFromContext(context, {
    action: 'notification_broadcast_created',
    resourceType: 'notification',
    resourceId: String(row.id),
  })
  return { id: String(row.id) }
})

const recall = impl.recall.handler(({ input, context }) => {
  const result = recallMessage(context.db, idFromString(input.id))
  if (result.newlyRecalled) {
    recordAuditEventFromContext(context, {
      action: result.kind === 'broadcast' ? 'notification_broadcast_recalled' : 'notification_admin_recalled',
      resourceType: 'notification',
      resourceId: String(result.id),
    })
  }
  return { id: String(result.id), recalledAt: result.recalledAt.toISOString() }
})

export const adminNotificationsRouter = impl.router({ sendDirect, sendBroadcast: sendBroadcastProc, recall })
