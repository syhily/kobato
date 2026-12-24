import type { FriendRow } from '@kobato/db/sqlite/types'

import { createElement } from 'react'

import type { AdminNotificationRow } from '../../infra/email/templates/AdminNotificationEmail'
import type { SendResult } from '../../infra/email/types'

import { requireSettingsSection } from '../../floor/settings/snapshot'
import { sendAdminNotification } from '../../infra/email/admin-notification'
import { AdminNotificationEmail } from '../../infra/email/templates/AdminNotificationEmail'
import { emailTranslator } from '../../infra/email/translator'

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
