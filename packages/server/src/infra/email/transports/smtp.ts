import type {
  EmailMessage,
  MailTransport,
  MailTransportConfig,
  SendOptions,
  SendResult,
} from '@kobato/server/infra/email/types'

import { DEFAULT_LOCALE } from '@kobato/api/floor/i18n/locales'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { getLogger } from '@kobato/server/infra/logger'
import nodemailer, { type Transporter } from 'nodemailer'

const log = getLogger('email')

export interface SmtpConfig extends MailTransportConfig {
  host: string
  port: number
  user: string
  pass: string
  secure?: boolean
  requireTls?: boolean
  rejectUnauthorized?: boolean
}

export class SmtpTransport implements MailTransport {
  readonly name = 'smtp'

  private readonly transporter: Transporter

  constructor(private readonly config: SmtpConfig) {
    this.transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure ?? config.port === 465,
      requireTLS: config.requireTls ?? true,
      tls: {
        rejectUnauthorized: config.rejectUnauthorized ?? true,
      },
      auth: { user: config.user, pass: config.pass },
    })
  }

  async send(message: EmailMessage, options: SendOptions = {}): Promise<SendResult> {
    const { enabled, host, user, pass, sender } = this.config
    const t = createServerTranslator(this.config.locale ?? DEFAULT_LOCALE)

    if (!enabled) {
      log.debug('SMTP mail send skipped: disabled', { to: message.to, subject: message.subject })
      return { ok: false, reason: 'disabled', message: t.format('email.error.disabled') }
    }
    if (!host || !user || !pass || !sender) {
      log.warn('SMTP mail send skipped: unconfigured', { to: message.to, subject: message.subject })
      return {
        ok: false,
        reason: 'unconfigured',
        message: t.format('email.error.smtpUnconfigured'),
      }
    }

    try {
      await this.transporter.sendMail({
        from: sender,
        to: message.to,
        ...(options.bcc && options.bcc.length > 0 ? { bcc: options.bcc } : {}),
        subject: message.subject,
        html: message.html,
      })
      return { ok: true }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error)
      log.error('SMTP mail send failed', { to: message.to, subject: message.subject, error })
      return { ok: false, reason: 'network', message: errorMessage }
    }
  }
}
