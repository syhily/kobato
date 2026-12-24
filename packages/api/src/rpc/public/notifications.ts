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
} from '../../contracts/public/notifications'
import { defineMutation, defineQuery } from '../define-procedure'

export const notificationsContract = {
  list: defineQuery().input(listNotificationsInput).output(listNotificationsOutput),
  unreadCount: defineQuery().output(unreadCountOutput),
  markRead: defineMutation().input(markNotificationsReadInput).output(unreadCountOutput),
  markUnread: defineMutation().input(markNotificationsUnreadInput).output(unreadCountOutput),
  thread: defineQuery().input(notificationThreadInput).output(notificationThreadOutput),
  reply: defineMutation().input(replyNotificationInput).output(replyNotificationOutput),
}
