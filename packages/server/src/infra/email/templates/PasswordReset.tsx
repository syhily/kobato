import type { ServerTranslator } from '../../i18n'

import { Link, Text } from '../render'
import { EmailLayout } from './layout/EmailLayout'

interface Props {
  t: ServerTranslator
  receiver: string
  link: string
}

export function PasswordReset({ t, receiver, link }: Props) {
  return (
    <EmailLayout t={t} receiver={receiver} preview={t.format('email.passwordReset.preview')}>
      <Text emailRule="title" dark="text-primary">
        {t.format('email.passwordReset.title')}
      </Text>

      <Text emailRule="copy" dark="text-secondary">
        {t.format('email.passwordReset.body')}
      </Text>

      <div data-email-rule="cta-pad">
        <Link href={link} target="_blank" rel="noreferrer" emailRule="cta" dark="cta">
          {t.format('email.passwordReset.cta')}
        </Link>
      </div>

      <Text emailRule="link-note" dark="text-muted">
        {link}
      </Text>

      <Text emailRule="ignore-note" dark="text-muted">
        {t.format('email.passwordReset.ignore')}
      </Text>
    </EmailLayout>
  )
}

export default PasswordReset
