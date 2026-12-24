import type { ServerTranslator } from '@kobato/server/infra/i18n'

import { Text } from '@kobato/server/infra/email/render'
import { EmailLayout } from '@kobato/server/infra/email/templates/layout/EmailLayout'

interface Props {
  t: ServerTranslator
  receiver: string
  otpCode: string
  expiresMinutes: number
}

export function SignInOtp({ t, receiver, otpCode, expiresMinutes }: Props) {
  return (
    <EmailLayout t={t} receiver={receiver} preview={t.format('email.signInOtp.preview', { otpCode, expiresMinutes })}>
      <Text emailRule="copy" dark="text-secondary">
        {t.format('email.signInOtp.body')}
      </Text>

      <div data-email-rule="otp" data-email-dark="card cta-text">
        {otpCode}
      </div>

      <Text emailRule="expire-note" dark="text-muted">
        {t.format('email.signInOtp.note', { expiresMinutes })}
      </Text>
    </EmailLayout>
  )
}

export default SignInOtp
