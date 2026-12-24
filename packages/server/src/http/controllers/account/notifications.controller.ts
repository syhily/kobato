import { idFromString } from '@kobato/api/floor/utils/id'
import { accountNotificationsContract } from '@kobato/api/rpc/account/notifications'
import {
  countUnreadNotifications,
  markNotificationsRead,
  markNotificationsUnread,
} from '@kobato/db/sqlite/operations/engagement/notification'
import { getThread, listInbox, replyToThread } from '@kobato/server/domains/notifications/service'
import { implementForAccess, notificationReplyRateLimit, resourceRateLimit } from '@kobato/server/http/orpc-base'

const impl = implementForAccess(accountNotificationsContract, 'authenticated')

const list = impl.list.handler(({ input, context }) =>
  listInbox(context.db, idFromString(context.viewer.id), {
    tab: input.tab,
    cursor: input.cursor !== undefined ? idFromString(input.cursor) : undefined,
    limit: input.limit,
    locale: context.localization.locale,
  }),
)

const unread = impl.unreadCount.handler(({ context }) => ({
  count: countUnreadNotifications(context.db, idFromString(context.viewer.id)),
}))

const markReadProc = impl.markRead.handler(({ input, context }) => {
  const userId = idFromString(context.viewer.id)
  markNotificationsRead(
    context.db,
    userId,
    input.ids?.map((id) => idFromString(id)),
  )
  return { count: countUnreadNotifications(context.db, userId) }
})

const markUnreadProc = impl.markUnread.handler(({ input, context }) => {
  const userId = idFromString(context.viewer.id)
  markNotificationsUnread(
    context.db,
    userId,
    input.ids.map((id) => idFromString(id)),
  )
  return { count: countUnreadNotifications(context.db, userId) }
})

const thread = impl.thread.handler(({ input, context }) =>
  getThread(context.db, context.viewer, idFromString(input.threadId), context.localization.locale),
)

const reply = impl
  .use(resourceRateLimit)
  .use(notificationReplyRateLimit)
  .reply.handler(async ({ input, context }) => {
    const result = await replyToThread(
      context.db,
      context.viewer,
      {
        threadId: idFromString(input.threadId),
        body: input.body,
      },
      context.settings,
    )
    return { message: result.message, threadId: String(result.threadId) }
  })

export const accountNotificationsRouter = impl.router({
  list,
  unreadCount: unread,
  markRead: markReadProc,
  markUnread: markUnreadProc,
  thread,
  reply,
})
