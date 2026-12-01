import type { SendResult } from '@kobato/server/infra/email/types'
import type { Logger } from '@kobato/server/infra/logger'
import type { ReactElement } from 'react'

import { requireSettingsSection } from '@kobato/server/floor/settings/snapshot'
import { render } from '@kobato/server/infra/email/render'
import { sendEmail } from '@kobato/server/infra/email/sender'
import { emailTranslator } from '@kobato/server/infra/email/translator'

export async function sendAdminNotification({
  subject,
  element,
}: {
  subject: string
  element: ReactElement
}): Promise<SendResult> {
  const siteIdentity = requireSettingsSection('siteIdentity')
  const html = render(element)
  const t = emailTranslator()
  return sendEmail(
    siteIdentity.author.email,
    t.format('email.adminNotification.subject', { siteTitle: siteIdentity.title, subject }),
    html,
  )
}

export function fireAndForgetNotify(promise: Promise<unknown>, log: Logger, what: string): void {
  void promise.catch((error) => {
    log.error('Failed to send admin notification email', { kind: what, error })
  })
}
