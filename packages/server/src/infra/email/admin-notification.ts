import type { ReactElement } from 'react'

import type { Logger } from '../logger'
import type { SendResult } from './types'

import { requireSettingsSection } from '../../floor/settings/snapshot'
import { render } from './render'
import { sendEmail } from './sender'
import { emailTranslator } from './translator'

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
