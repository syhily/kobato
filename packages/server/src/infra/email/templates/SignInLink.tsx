import type { SiteIdentitySettings } from '@kobato/api/floor/settings/types'
import type { ServerTranslator } from '@kobato/server/infra/i18n'

import { Link, Text } from '@kobato/server/infra/email/render'
import { EmailLayout } from '@kobato/server/infra/email/templates/layout/EmailLayout'

interface Props {
  t: ServerTranslator
  site: SiteIdentitySettings
  receiver: string
  link: string
  expiresMinutes: number
}

export function SignInLink({ t, site, receiver, link, expiresMinutes }: Props) {
  return (
    <EmailLayout
      t={t}
      site={site}
      receiver={receiver}
      preview={t.format('email.signInLink.preview', { expiresMinutes })}
    >
      <Text emailRule="title" dark="text-primary">
        {t.format('email.signInLink.title')}
      </Text>

      <Text emailRule="copy" dark="text-secondary">
        {t.format('email.signInLink.body', { expiresMinutes })}
      </Text>

      <div data-email-rule="cta-pad">
        <Link href={link} target="_blank" rel="noreferrer" emailRule="cta" dark="cta">
          {t.format('email.signInLink.cta')}
        </Link>
      </div>

      <Text emailRule="link-note" dark="text-muted">
        {link}
      </Text>

      <Text emailRule="ignore-note" dark="text-muted">
        {t.format('email.signInLink.ignore')}
      </Text>
    </EmailLayout>
  )
}

export default SignInLink
