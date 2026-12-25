import type { EmailEnv } from '@kobato/server/infra/email/env'
import type { SendResult } from '@kobato/server/infra/email/types'
import type { Logger } from '@kobato/server/infra/logger'
import type { ReactElement } from 'react'

import { render } from '@kobato/server/infra/email/render'
import { sendEmail } from '@kobato/server/infra/email/sender'

export async function sendAdminNotification({
  env,
  subject,
  element,
}: {
  env: EmailEnv
  subject: string
  element: ReactElement
}): Promise<SendResult> {
  const { site, t } = env
  const html = render(element)
  return sendEmail(
    env,
    site.author.email,
    t.format('email.adminNotification.subject', { siteTitle: site.title, subject }),
    html,
  )
}

export function fireAndForgetNotify(promise: Promise<unknown>, log: Logger, what: string): void {
  void promise.catch((error) => {
    log.error('Failed to send admin notification email', { kind: what, error })
  })
}
