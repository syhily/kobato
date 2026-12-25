import type { SiteIdentitySettings } from '@kobato/api/floor/settings/types'
import type { ServerTranslator } from '@kobato/server/infra/i18n'

import { Link, Text } from '@kobato/server/infra/email/render'
import { EmailLayout } from '@kobato/server/infra/email/templates/layout/EmailLayout'

interface Props {
  t: ServerTranslator
  site: SiteIdentitySettings
  receiver: string
  fromName: string
  confirmLink: string
  expiresHours: number
}

export function ConfirmSubscription({ t, site, receiver, fromName, confirmLink, expiresHours }: Props) {
  return (
    <EmailLayout
      t={t}
      site={site}
      receiver={receiver}
      preview={t.format('email.newsletterConfirm.preview', { fromName })}
    >
      <Text emailRule="title" dark="text-primary">
        {t.format('email.newsletterConfirm.title')}
      </Text>

      <Text emailRule="copy" dark="text-secondary">
        {t.format('email.newsletterConfirm.body', { fromName, expiresHours })}
      </Text>

      <div data-email-rule="cta-pad">
        <Link href={confirmLink} target="_blank" rel="noreferrer" emailRule="cta" dark="cta">
          {t.format('email.newsletterConfirm.cta')}
        </Link>
      </div>

      <Text emailRule="link-note" dark="text-muted">
        {confirmLink}
      </Text>

      <Text emailRule="ignore-note" dark="text-muted">
        {t.format('email.newsletterConfirm.ignore')}
      </Text>
    </EmailLayout>
  )
}

export default ConfirmSubscription
