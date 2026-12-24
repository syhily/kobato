import type { FriendRow } from '@kobato/db/sqlite/types'
import type { AdminNotificationRow } from '@kobato/server/infra/email/templates/AdminNotificationEmail'
import type { SendResult } from '@kobato/server/infra/email/types'

import { requireSettingsSection } from '@kobato/server/floor/settings/snapshot'
import { sendAdminNotification } from '@kobato/server/infra/email/admin-notification'
import { AdminNotificationEmail } from '@kobato/server/infra/email/templates/AdminNotificationEmail'
import { emailTranslator } from '@kobato/server/infra/email/translator'
import { createElement } from 'react'

export async function sendNewFriendApplication(friend: FriendRow): Promise<SendResult> {
  const siteIdentity = requireSettingsSection('siteIdentity')
  const t = emailTranslator()
  const rows: AdminNotificationRow[] = [
    { label: t.format('email.friendApplication.rowWebsite'), value: friend.website },
    { label: t.format('email.friendApplication.rowHomepage'), value: friend.homepage },
    ...(friend.description !== null
      ? [{ label: t.format('email.friendApplication.rowDescription'), value: friend.description }]
      : []),
    ...(friend.rssUrl !== null ? [{ label: t.format('email.friendApplication.rowRss'), value: friend.rssUrl }] : []),
  ]
  return sendAdminNotification({
    subject: t.format('email.friendApplication.subjectSuffix'),
    element: createElement(AdminNotificationEmail, {
      t,
      preview: t.format('email.friendApplication.preview', { website: friend.website }),
      title: t.format('email.friendApplication.title'),
      mutedNote: t.format('email.friendApplication.mutedNote'),
      rows,
      cta: { label: t.format('email.friendApplication.cta'), href: `${siteIdentity.website}/admin/taxonomy/friends` },
    }),
  })
}
