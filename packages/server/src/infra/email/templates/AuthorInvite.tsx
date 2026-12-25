import type { SiteIdentitySettings } from '@kobato/api/floor/settings/types'
import type { ServerTranslator } from '@kobato/server/infra/i18n'

import { Link, Text } from '@kobato/server/infra/email/render'
import { EmailLayout } from '@kobato/server/infra/email/templates/layout/EmailLayout'

interface Props {
  t: ServerTranslator
  site: SiteIdentitySettings
  receiver: string
  inviter: string
  link: string
}

export function AuthorInvite({ t, site, receiver, inviter, link }: Props) {
  return (
    <EmailLayout
      t={t}
      site={site}
      receiver={receiver}
      preview={t.format('email.authorInvite.preview', { inviter, siteTitle: site.title })}
    >
      <Text emailRule="title" dark="text-primary">
        {t.format('email.authorInvite.title', { inviter })}
      </Text>

      <div data-email-rule="card" data-email-dark="card">
        <Text emailRule="card-copy" dark="text-secondary">
          {t.format('email.authorInvite.body')}
        </Text>
      </div>

      <div data-email-rule="cta-pad">
        <Link href={link} target="_blank" rel="noreferrer" emailRule="cta" dark="cta">
          {t.format('email.authorInvite.cta')}
        </Link>
      </div>

      <Text emailRule="link-note" dark="text-muted">
        {link}
      </Text>

      <Text emailRule="ignore-note" dark="text-muted">
        {t.format('email.authorInvite.ignore')}
      </Text>
    </EmailLayout>
  )
}

export default AuthorInvite
