import type {
  NotificationDto,
  NotificationKind,
  NotificationSenderDto,
  NotificationTab,
  ThreadMessageDto,
} from '@kobato/api/contracts/account/notifications'
import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { NotificationRow } from '@kobato/db/sqlite/types'
import type { Actor } from '@kobato/server/domains/identity/types'
import type { SystemNotificationMessage } from '@kobato/server/domains/notifications/message'
import type { ServerTranslator } from '@kobato/server/infra/i18n'

import { DEFAULT_LOCALE } from '@kobato/api/floor/i18n/locales'
import {
  createNotificationWithRecipients,
  findNotificationById,
  listThreadNotifications,
  notificationInboxQuery,
  recallNotification,
  type NewNotificationRow,
} from '@kobato/db/sqlite/operations/engagement/notification'
import {
  findUserNamesByIds,
  isActiveUserId,
  isThreadParticipant,
  listRecipientUserIds,
  listThreadParticipantIds,
} from '@kobato/db/sqlite/operations/engagement/notification-recipients'
import { queueNotificationEmail } from '@kobato/server/domains/notifications/email'
import { encodeNotificationDescriptor, resolveNotificationMessage } from '@kobato/server/domains/notifications/message'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'

const LIST_BODY_PREVIEW_LENGTH = 200

function toNotificationDto(
  row: NotificationRow,
  sender: NotificationSenderDto | null,
  read: boolean,
  t: ServerTranslator,
): NotificationDto {
  const resolved = resolveNotificationMessage(row, t)
  return {
    id: String(row.id),
    threadId: String(row.threadId),
    kind: row.kind,
    title: resolved.title,
    body: resolved.body.slice(0, LIST_BODY_PREVIEW_LENGTH),
    sender,
    replyable: row.replyable,
    source: row.source,
    actionUrl: row.actionUrl,
    createdAt: row.createdAt.toISOString(),
    read,
  }
}

function senderDtosByIds(db: Database, senderIds: Iterable<number>): Map<number, NotificationSenderDto> {
  const names = findUserNamesByIds(db, [...senderIds])
  return new Map([...names].map(([id, name]) => [id, { id: String(id), name }]))
}

function createAndFanOut(
  db: Database,
  data: NewNotificationRow & { threadId?: number },
  recipientIds: readonly number[],
  options?: { readRecipientIds?: readonly number[] },
): NotificationRow {
  if (recipientIds.length === 0) {
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('notifications.error.noRecipients'))
  }
  return createNotificationWithRecipients(db, data, [...new Set(recipientIds)], options)
}

export function notifyAdmins(
  db: Database,
  message: SystemNotificationMessage,
  settings: BlogSettingsBundle | null,
  send?: Parameters<typeof queueNotificationEmail>[4],
): NotificationRow | null {
  const adminIds = listRecipientUserIds(db, { adminsOnly: true })
  if (adminIds.length === 0) {
    return null
  }
  const descriptor = encodeNotificationDescriptor(message)
  const row = createAndFanOut(
    db,
    {
      kind: 'admin',
      senderId: null,
      replyable: false,
      ...descriptor,
      source: message.source ?? null,
      actionUrl: message.actionUrl ?? null,
    },
    adminIds,
  )
  queueNotificationEmail(db, row, adminIds, settings, send)
  return row
}

export function sendDirectMessage(
  db: Database,
  senderId: number,
  recipientId: number,
  input: { title: string; body: string },
  settings: BlogSettingsBundle | null,
): NotificationRow {
  if (recipientId === senderId) {
    throw new DomainError('BAD_REQUEST', descriptorFor('notifications.error.selfDirect'))
  }
  if (!isActiveUserId(db, recipientId)) {
    throw new DomainError('NOT_FOUND', descriptorFor('notifications.error.targetNotFound'))
  }
  const row = createAndFanOut(db, { kind: 'direct', senderId, replyable: true, title: input.title, body: input.body }, [
    recipientId,
  ])
  queueNotificationEmail(db, row, [recipientId], settings)
  return row
}

export function sendBroadcast(
  db: Database,
  senderId: number,
  input: { title: string; body: string; replyable: boolean },
): NotificationRow {
  const userIds = listRecipientUserIds(db, { adminsOnly: false })
  if (userIds.every((id) => id === senderId)) {
    throw new DomainError('BAD_REQUEST', descriptorFor('notifications.error.noAudience'))
  }
  return createAndFanOut(
    db,
    { kind: 'broadcast', senderId, replyable: input.replyable, title: input.title, body: input.body },
    userIds,
    { readRecipientIds: [senderId] },
  )
}

interface RecalledMessage {
  id: number
  kind: NotificationKind
  recalledAt: Date
  newlyRecalled: boolean
}

export function recallMessage(db: Database, id: number): RecalledMessage {
  const existing = findNotificationById(db, id)
  if (existing === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('notifications.error.messageNotFound'))
  }
  if (existing.kind === 'direct') {
    throw new DomainError('BAD_REQUEST', descriptorFor('notifications.error.recallDirect'))
  }
  const result = recallNotification(db, id)
  if (result === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('notifications.error.messageNotFound'))
  }
  return {
    id: result.row.id,
    kind: result.row.kind,
    recalledAt: result.row.recalledAt!,
    newlyRecalled: result.recalled,
  }
}

interface InboxPage {
  items: NotificationDto[]
  nextCursor: string | null
}

export async function listInbox(
  db: Database,
  userId: number,
  input: { tab: NotificationTab; cursor?: number; limit: number; locale?: AppLocale },
): Promise<InboxPage> {
  const kinds =
    input.tab === 'direct'
      ? (['direct'] as const)
      : input.tab === 'announce'
        ? (['admin', 'broadcast'] as const)
        : undefined
  const rows = await notificationInboxQuery(db, userId, {
    kinds,
    unreadOnly: input.tab === 'unread',
    cursorId: input.cursor,
    limit: input.limit + 1,
  })
  const page = rows.slice(0, input.limit)
  const t = createServerTranslator(input.locale ?? DEFAULT_LOCALE)
  const senders = senderDtosByIds(
    db,
    page.map((row) => row.message.senderId).filter((id): id is number => id !== null),
  )
  return {
    items: page.map((row) =>
      toNotificationDto(
        row.message,
        row.message.senderId !== null ? (senders.get(row.message.senderId) ?? null) : null,
        row.recipient.readAt !== null,
        t,
      ),
    ),
    nextCursor: rows.length > input.limit ? String(page[page.length - 1].message.id) : null,
  }
}

async function loadThread(db: Database, threadId: number): Promise<NotificationRow[]> {
  const messages = await listThreadNotifications(db, threadId)
  if (messages.length === 0) {
    throw new DomainError('NOT_FOUND', descriptorFor('notifications.error.messageNotFound'))
  }
  return messages
}

function assertParticipant(db: Database, threadId: number, userId: number): void {
  if (!isThreadParticipant(db, threadId, userId)) {
    throw new DomainError('NOT_FOUND', descriptorFor('notifications.error.messageNotFound'))
  }
}

function canReplyInThread(root: NotificationRow, actor: Actor): boolean {
  if (root.recalledAt !== null) {
    return false
  }
  if (root.kind === 'direct') {
    return true
  }
  return root.kind === 'broadcast' && root.replyable && root.senderId !== null && actor.role !== 'admin'
}

interface ThreadView {
  messages: ThreadMessageDto[]
  canReply: boolean
}

export async function getThread(
  db: Database,
  actor: Actor,
  threadId: number,
  locale: AppLocale = DEFAULT_LOCALE,
): Promise<ThreadView> {
  const userId = actor.id
  const messages = await loadThread(db, threadId)
  const root = messages[0]
  if (root.recalledAt !== null) {
    throw new DomainError('NOT_FOUND', descriptorFor('notifications.error.messageNotFound'))
  }
  assertParticipant(db, threadId, userId)
  const senders = senderDtosByIds(
    db,
    messages.map((row) => row.senderId).filter((id): id is number => id !== null),
  )
  const t = createServerTranslator(locale)
  return {
    messages: messages.map((row) => ({
      id: String(row.id),
      body: resolveNotificationMessage(row, t).body,
      sender: row.senderId !== null ? (senders.get(row.senderId) ?? null) : null,
      mine: row.senderId === userId,
      createdAt: row.createdAt.toISOString(),
    })),
    canReply: canReplyInThread(root, actor),
  }
}

export async function replyToThread(
  db: Database,
  actor: Actor,
  input: { threadId: number; body: string },
  settings: BlogSettingsBundle | null,
): Promise<{ message: ThreadMessageDto; threadId: number }> {
  const userId = actor.id
  const messages = await loadThread(db, input.threadId)
  const root = messages[0]
  assertParticipant(db, input.threadId, userId)
  if (!canReplyInThread(root, actor)) {
    throw new DomainError('BAD_REQUEST', descriptorFor('notifications.error.notReplyable'))
  }
  let recipients: number[]
  let readRecipientIds: number[] | undefined
  if (root.kind === 'broadcast') {
    recipients = listRecipientUserIds(db, { adminsOnly: true })
    if (recipients.length === 0) {
      throw new DomainError('BAD_REQUEST', descriptorFor('notifications.error.noAdminRecipients'))
    }
    readRecipientIds = [userId]
  } else {
    recipients = listThreadParticipantIds(db, input.threadId).filter((id) => id !== userId)
    if (recipients.length === 0) {
      throw new DomainError('BAD_REQUEST', descriptorFor('notifications.error.noThreadRecipients'))
    }
  }
  const fanOutRecipients = readRecipientIds !== undefined ? [...recipients, ...readRecipientIds] : recipients
  const row = createAndFanOut(
    db,
    {
      kind: 'direct',
      senderId: userId,
      replyable: true,
      title: root.title,
      body: input.body,
      ...(readRecipientIds === undefined ? { threadId: root.threadId } : {}),
    },
    fanOutRecipients,
    readRecipientIds !== undefined ? { readRecipientIds } : undefined,
  )
  queueNotificationEmail(db, row, recipients, settings)
  return {
    message: {
      id: String(row.id),
      body: row.body,
      sender: senderDtosByIds(db, [userId]).get(userId) ?? null,
      mine: true,
      createdAt: row.createdAt.toISOString(),
    },
    threadId: readRecipientIds === undefined ? root.threadId : row.threadId,
  }
}
