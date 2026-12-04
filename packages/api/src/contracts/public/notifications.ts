import { idString, isoDateTime, nullableIdString, optionalIdString } from '@kobato/api/contracts/primitives'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const NOTIFICATION_KINDS = ['direct', 'admin', 'broadcast'] as const
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]

export const NOTIFICATION_TABS = ['all', 'unread', 'direct', 'announce'] as const
export type NotificationTab = (typeof NOTIFICATION_TABS)[number]

export const JOB_RUN_NOTIFICATION_SOURCE = 'job-run'

export const notificationSenderDto = z.object({
  id: idString,
  name: z.string().trim(),
})
export type NotificationSenderDto = z.output<typeof notificationSenderDto>

export const notificationDto = z.object({
  id: idString,
  threadId: idString,
  kind: z.enum(NOTIFICATION_KINDS),
  title: z.string().trim(),
  body: verbatimStringSchema,
  sender: notificationSenderDto.nullable(),
  replyable: z.boolean(),
  source: z.string().trim().nullable(),
  actionUrl: z.string().trim().nullable(),
  createdAt: isoDateTime,
  read: z.boolean(),
})
export type NotificationDto = z.output<typeof notificationDto>

export const listNotificationsInput = z.object({
  tab: z.enum(NOTIFICATION_TABS).default('all'),
  cursor: optionalIdString,
  limit: z.int().min(1).max(50).default(20),
})

export const listNotificationsOutput = z.object({
  items: z.array(notificationDto),
  nextCursor: nullableIdString,
})

export const unreadCountOutput = z.object({
  count: z.int(),
})

export const markNotificationsReadInput = z.object({
  ids: z.array(idString).min(1).max(100).optional(),
})

export const markNotificationsUnreadInput = z.object({
  ids: z.array(idString).min(1).max(100),
})

export const threadMessageDto = z.object({
  id: idString,
  body: verbatimStringSchema,
  sender: notificationSenderDto.nullable(),
  mine: z.boolean(),
  createdAt: isoDateTime,
})
export type ThreadMessageDto = z.output<typeof threadMessageDto>

export const notificationThreadInput = z.object({
  threadId: idString,
})

export const notificationThreadOutput = z.object({
  messages: z.array(threadMessageDto),
  canReply: z.boolean(),
})

export const replyNotificationInput = z.object({
  threadId: idString,
  body: z.string().trim().min(1, 'notifications.validation.replyBody').max(5000),
})

export const replyNotificationOutput = z.object({
  message: threadMessageDto,
  threadId: idString,
})
