import type { BlogSettingsBundle, SiteIdentitySettings } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { NotificationRow } from '@kobato/db/sqlite/types'
import type { ResolvedNotificationMessage } from '@kobato/server/domains/notifications/message'
import type { SendResult } from '@kobato/server/infra/email/types'
import type { ServerTranslator } from '@kobato/server/infra/i18n'

import {
  findUserEmailsByIds,
  findUserNamesByIds,
} from '@kobato/db/sqlite/operations/engagement/notification-recipients'
import { resolveNotificationMessage } from '@kobato/server/domains/notifications/message'
import { fireAndForgetNotify } from '@kobato/server/infra/email/admin-notification'
import { emailEnvFromSettings } from '@kobato/server/infra/email/env'
import { render } from '@kobato/server/infra/email/render'
import { sendEmail } from '@kobato/server/infra/email/sender'
import { AdminNotificationEmail } from '@kobato/server/infra/email/templates/AdminNotificationEmail'
import { getLogger } from '@kobato/server/infra/logger'
import { createElement } from 'react'

const log = getLogger('notifications.email')

function notificationEmailsEnabled(settings: BlogSettingsBundle | null): boolean {
  const mail = settings?.mail?.mail
  return mail?.enabled === true && mail.notificationEmails !== false
}

function notificationEmailSubject(row: NotificationRow, siteTitle: string, t: ServerTranslator, title: string): string {
  return t.format(row.kind === 'admin' ? 'email.notification.adminSubject' : 'email.notification.directSubject', {
    siteTitle,
    title,
  })
}

function renderNotificationEmail(
  row: NotificationRow,
  site: SiteIdentitySettings,
  receiver: string,
  t: ServerTranslator,
  message: ResolvedNotificationMessage,
): string {
  const isAdminAlert = row.kind === 'admin'
  return render(
    createElement(AdminNotificationEmail, {
      t,
      site,
      receiver,
      preview: message.title,
      title: t.format(isAdminAlert ? 'email.notification.adminTitle' : 'email.notification.directTitle'),
      rows: [
        { label: t.format('email.notification.rowTitle'), value: message.title },
        { label: t.format('email.notification.rowBody'), value: message.body },
      ],
      cta: isAdminAlert
        ? {
            label: t.format('email.notification.adminCta'),
            href: `${site.website.replace(/\/+$/, '')}/admin`,
          }
        : { label: t.format('email.notification.directCta'), href: site.website },
      footerNote: t.format('email.notification.footerNote'),
    }),
  )
}

function logSendResult(notificationId: number, userId: number, result: SendResult): void {
  if (!result.ok) {
    log.warn('notification email not sent', { notificationId, userId, reason: result.reason })
  }
}

export async function sendNotificationEmail(
  db: Database,
  row: NotificationRow,
  recipientIds: readonly number[],
  settings: BlogSettingsBundle | null,
  send: typeof sendEmail = sendEmail,
): Promise<void> {
  const env = emailEnvFromSettings(settings)
  if (env === null || row.kind === 'broadcast' || !notificationEmailsEnabled(settings)) {
    return
  }
  const emails = findUserEmailsByIds(db, recipientIds)
  if (emails.size === 0) {
    return
  }
  const names = findUserNamesByIds(db, [...emails.keys()])
  const { site, t } = env
  const message = resolveNotificationMessage(row, t)
  const subject = notificationEmailSubject(row, site.title, t, message.title)
  for (const [userId, email] of emails) {
    try {
      const html = renderNotificationEmail(row, site, names.get(userId) ?? site.author.name, t, message)
      const result = await send(env, email, subject, html)
      logSendResult(row.id, userId, result)
    } catch (error) {
      log.error('failed to send notification email', { notificationId: row.id, error })
    }
  }
}

export function queueNotificationEmail(
  db: Database,
  row: NotificationRow,
  recipientIds: readonly number[],
  settings: BlogSettingsBundle | null,
  send?: typeof sendEmail,
): void {
  fireAndForgetNotify(sendNotificationEmail(db, row, recipientIds, settings, send), log, 'notification')
}
