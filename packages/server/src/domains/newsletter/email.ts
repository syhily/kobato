import { createElement } from 'react'

import type { SendResult } from '../../infra/email/types'

import { requireSettingsSection } from '../../floor/settings/snapshot'
import { render } from '../../infra/email/render'
import { sendEmail } from '../../infra/email/sender'
import ConfirmSubscription from '../../infra/email/templates/ConfirmSubscription'
import { emailTranslator } from '../../infra/email/translator'

export async function sendConfirmSubscription(
  email: string,
  confirmLink: string,
  expiresHours: number,
): Promise<SendResult> {
  const siteIdentity = requireSettingsSection('siteIdentity')
  const { newsletter } = requireSettingsSection('newsletter')
  const fromName = newsletter.fromName.trim() !== '' ? newsletter.fromName : siteIdentity.title
  const subjectPrefix = newsletter.subjectPrefix.trim() !== '' ? newsletter.subjectPrefix : siteIdentity.title
  const t = emailTranslator()
  const html = render(
    createElement(ConfirmSubscription, {
      t,
      receiver: email,
      fromName,
      confirmLink,
      expiresHours,
    }),
  )
  return sendEmail(email, t.format('email.newsletterConfirm.subject', { subjectPrefix }), html)
}
