import type { NewsletterSettings } from '@kobato/api/floor/settings/types'
import type { EmailEnv } from '@kobato/server/infra/email/env'
import type { SendResult } from '@kobato/server/infra/email/types'

import { render } from '@kobato/server/infra/email/render'
import { sendEmail } from '@kobato/server/infra/email/sender'
import ConfirmSubscription from '@kobato/server/infra/email/templates/ConfirmSubscription'
import { createElement } from 'react'

export async function sendConfirmSubscription(
  env: EmailEnv,
  email: string,
  confirmLink: string,
  expiresHours: number,
  newsletterSection: NewsletterSettings,
): Promise<SendResult> {
  const { site, t } = env
  const { newsletter } = newsletterSection
  const fromName = newsletter.fromName.trim() !== '' ? newsletter.fromName : site.title
  const subjectPrefix = newsletter.subjectPrefix.trim() !== '' ? newsletter.subjectPrefix : site.title
  const html = render(
    createElement(ConfirmSubscription, {
      t,
      site,
      receiver: email,
      fromName,
      confirmLink,
      expiresHours,
    }),
  )
  return sendEmail(env, email, t.format('email.newsletterConfirm.subject', { subjectPrefix }), html)
}
