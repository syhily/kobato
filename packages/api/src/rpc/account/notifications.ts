import {
  listNotificationsInput,
  listNotificationsOutput,
  markNotificationsReadInput,
  markNotificationsUnreadInput,
  notificationThreadInput,
  notificationThreadOutput,
  replyNotificationInput,
  replyNotificationOutput,
  unreadCountOutput,
} from '@kobato/api/contracts/account/notifications'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const accountNotificationsContract = {
  list: defineQuery({ access: 'authenticated' }).input(listNotificationsInput).output(listNotificationsOutput),
  unreadCount: defineQuery({ access: 'authenticated' }).output(unreadCountOutput),
  markRead: defineMutation({ access: 'authenticated' }).input(markNotificationsReadInput).output(unreadCountOutput),
  markUnread: defineMutation({ access: 'authenticated' }).input(markNotificationsUnreadInput).output(unreadCountOutput),
  thread: defineQuery({ access: 'authenticated' }).input(notificationThreadInput).output(notificationThreadOutput),
  reply: defineMutation({ access: 'authenticated' }).input(replyNotificationInput).output(replyNotificationOutput),
}
