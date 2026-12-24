import type { ServerTranslator } from '../../i18n'

import { requireSettingsSection } from '../../../floor/settings/snapshot'
import { Link, Text } from '../render'
import { EmailLayout } from './layout/EmailLayout'

interface Props {
  t: ServerTranslator
  receiver: string
  inviter: string
  link: string
}

export function AuthorInvite({ t, receiver, inviter, link }: Props) {
  const siteIdentity = requireSettingsSection('siteIdentity')

  return (
    <EmailLayout
      t={t}
      receiver={receiver}
      preview={t.format('email.authorInvite.preview', { inviter, siteTitle: siteIdentity.title })}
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
