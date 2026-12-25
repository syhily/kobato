import type { FriendRow } from '@kobato/db/sqlite/types'
import type { EmailEnv } from '@kobato/server/infra/email/env'
import type { AdminNotificationRow } from '@kobato/server/infra/email/templates/AdminNotificationEmail'
import type { SendResult } from '@kobato/server/infra/email/types'

import { sendAdminNotification } from '@kobato/server/infra/email/admin-notification'
import { AdminNotificationEmail } from '@kobato/server/infra/email/templates/AdminNotificationEmail'
import { createElement } from 'react'

export async function sendNewFriendApplication(
  friend: FriendRow,
  env: EmailEnv,
  notify: typeof sendAdminNotification = sendAdminNotification,
): Promise<SendResult> {
  const { site, t } = env
  const rows: AdminNotificationRow[] = [
    { label: t.format('email.friendApplication.rowWebsite'), value: friend.website },
    { label: t.format('email.friendApplication.rowHomepage'), value: friend.homepage },
    ...(friend.description !== null
      ? [{ label: t.format('email.friendApplication.rowDescription'), value: friend.description }]
      : []),
    ...(friend.rssUrl !== null ? [{ label: t.format('email.friendApplication.rowRss'), value: friend.rssUrl }] : []),
  ]
  return notify({
    env,
    subject: t.format('email.friendApplication.subjectSuffix'),
    element: createElement(AdminNotificationEmail, {
      t,
      site,
      preview: t.format('email.friendApplication.preview', { website: friend.website }),
      title: t.format('email.friendApplication.title'),
      mutedNote: t.format('email.friendApplication.mutedNote'),
      rows,
      cta: { label: t.format('email.friendApplication.cta'), href: `${site.website}/admin/taxonomy/friends` },
    }),
  })
}
