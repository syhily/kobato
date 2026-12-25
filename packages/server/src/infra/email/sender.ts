import type { ServerMessageId } from '@kobato/server/floor/i18n/messages/server/en-US'
import type { EmailEnv } from '@kobato/server/infra/email/env'
import type { MailTransport, SendOptions, SendResult } from '@kobato/server/infra/email/types'

import { DEFAULT_LOCALE, type AppLocale } from '@kobato/api/floor/i18n/locales'
import { escapeHtml } from '@kobato/api/floor/sanitize/escape-html'
import { render } from '@kobato/server/infra/email/render'
import AuthorInvite from '@kobato/server/infra/email/templates/AuthorInvite'
import PasswordReset from '@kobato/server/infra/email/templates/PasswordReset'
import SignInLink from '@kobato/server/infra/email/templates/SignInLink'
import SignInOtp from '@kobato/server/infra/email/templates/SignInOtp'
import { MailgunTransport } from '@kobato/server/infra/email/transports/mailgun'
import { SmtpTransport } from '@kobato/server/infra/email/transports/smtp'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { getLogger } from '@kobato/server/infra/logger'
import { createHash } from 'node:crypto'

const log = getLogger('email')

const OTP_TTL_MINUTES = 5
const SIGNIN_LINK_TTL_MINUTES = 15

interface MailConfig {
  enabled: boolean
  notificationEmails: boolean
  sender: string
  transport: 'smtp' | 'mailgun'
  smtpHost: string
  smtpPort: number
  smtpUser: string
  smtpPass?: string | undefined
  smtpSecure: boolean
  smtpRequireTls: boolean
  smtpRejectUnauthorized: boolean
  mailgunDomain: string
  mailgunApiKey?: string | undefined
}

interface CheckMailReadyOptions {
  ignoreEnabled?: boolean
  locale?: AppLocale
}

interface BuildTransportOptions {
  forceEnabled?: boolean
  locale?: AppLocale
}

interface TransportRegistryEntry {
  isReady(mail: MailConfig): boolean
  unconfiguredKey: ServerMessageId
  build(mail: MailConfig, opts?: BuildTransportOptions): MailTransport
}

function mailReadinessMessage(key: ServerMessageId, locale: AppLocale): string {
  return createServerTranslator(locale).format(key)
}

const TRANSPORT_REGISTRY: Record<MailConfig['transport'], TransportRegistryEntry> = {
  smtp: {
    isReady: (mail) => Boolean(mail.smtpHost && mail.smtpUser && mail.smtpPass && mail.sender),
    unconfiguredKey: 'email.error.smtpUnconfigured',
    build: (mail, opts) =>
      new SmtpTransport({
        enabled: opts?.forceEnabled ?? mail.enabled,
        sender: mail.sender,
        host: mail.smtpHost,
        port: mail.smtpPort,
        user: mail.smtpUser,
        pass: mail.smtpPass ?? '',
        secure: mail.smtpSecure,
        requireTls: mail.smtpRequireTls,
        rejectUnauthorized: mail.smtpRejectUnauthorized,
        locale: opts?.locale,
      }),
  },
  mailgun: {
    isReady: (mail) => Boolean(mail.mailgunDomain && mail.mailgunApiKey && mail.sender),
    unconfiguredKey: 'email.error.mailgunUnconfigured',
    build: (mail, opts) =>
      new MailgunTransport({
        enabled: opts?.forceEnabled ?? mail.enabled,
        sender: mail.sender,
        domain: mail.mailgunDomain,
        apiKey: mail.mailgunApiKey ?? '',
        locale: opts?.locale,
      }),
  },
}

function isMailTransport(value: string): value is MailConfig['transport'] {
  return value === 'smtp' || value === 'mailgun'
}

function resolveTransportEntry(mail: MailConfig): TransportRegistryEntry {
  const transport = mail.transport ?? 'smtp'
  if (!isMailTransport(transport)) {
    log.warn('Unknown mail transport, falling back to SMTP', { transport })
    return TRANSPORT_REGISTRY.smtp
  }
  return TRANSPORT_REGISTRY[transport]
}

export function checkMailReady(
  mail: MailConfig,
  options: CheckMailReadyOptions = {},
): { ready: true } | { ready: false; reason: 'disabled' | 'unconfigured'; message: string } {
  const locale = options.locale ?? DEFAULT_LOCALE
  if (!options.ignoreEnabled && !mail.enabled) {
    return { ready: false, reason: 'disabled', message: mailReadinessMessage('email.error.disabled', locale) }
  }
  const entry = resolveTransportEntry(mail)
  if (!entry.isReady(mail)) {
    return {
      ready: false,
      reason: 'unconfigured',
      message: mailReadinessMessage(entry.unconfiguredKey, locale),
    }
  }
  return { ready: true }
}

interface InternalSendOptions {
  bcc?: string[]
}

let cachedTransport: { transport: MailTransport; fingerprint: string } | null = null

function computeMailFingerprint(mail: MailConfig): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        transport: mail.transport,
        enabled: mail.enabled,
        sender: mail.sender,
        smtpHost: mail.smtpHost,
        smtpPort: mail.smtpPort,
        smtpUser: mail.smtpUser,
        smtpPass: mail.smtpPass,
        smtpSecure: mail.smtpSecure,
        smtpRequireTls: mail.smtpRequireTls,
        smtpRejectUnauthorized: mail.smtpRejectUnauthorized,
        mailgunDomain: mail.mailgunDomain,
        mailgunApiKey: mail.mailgunApiKey,
      }),
    )
    .digest('hex')
}

export function invalidateMailTransportCache(): void {
  cachedTransport = null
}

function getTransport(env: EmailEnv): MailTransport {
  const mail = env.bundle.mail?.mail
  if (mail === undefined) {
    throw new Error('Mail settings section is not configured')
  }
  const fingerprint = computeMailFingerprint(mail)
  if (cachedTransport?.fingerprint === fingerprint) {
    return cachedTransport.transport
  }
  const transport = buildTransport(mail, { locale: env.t.locale })
  cachedTransport = { transport, fingerprint }
  return transport
}

function buildTransport(mail: MailConfig, opts: BuildTransportOptions = {}): MailTransport {
  return resolveTransportEntry(mail).build(mail, opts)
}

export async function sendEmail(
  env: EmailEnv,
  to: string,
  subject: string,
  html: string,
  options: InternalSendOptions = {},
): Promise<SendResult> {
  const transport = getTransport(env)
  const sendOptions: SendOptions = options.bcc ? { bcc: options.bcc } : {}
  return transport.send({ to, subject, html }, sendOptions)
}

export async function sendAuthorInvite(
  env: EmailEnv,
  user: { name: string; email: string },
  link: string,
  inviterName: string,
  inviterEmail?: string,
): Promise<SendResult> {
  const { site, t } = env
  const html = render(
    AuthorInvite({
      t,
      site,
      receiver: user.name,
      inviter: inviterName,
      link,
    }),
  )
  return sendEmail(env, user.email, t.format('email.authorInvite.subject', { siteTitle: site.title }), html, {
    bcc: inviterEmail ? [inviterEmail] : undefined,
  })
}

export async function sendPasswordReset(
  env: EmailEnv,
  user: { name: string; email: string },
  link: string,
): Promise<SendResult> {
  const { site, t } = env
  const html = render(
    PasswordReset({
      t,
      site,
      receiver: user.name,
      link,
    }),
  )
  return sendEmail(env, user.email, t.format('email.passwordReset.subject', { siteTitle: site.title }), html)
}

export async function sendSignInOtp(
  env: EmailEnv,
  user: { name: string; email: string },
  otpCode: string,
): Promise<SendResult> {
  const { site, t } = env
  const html = render(
    SignInOtp({
      t,
      site,
      receiver: user.name,
      otpCode,
      expiresMinutes: OTP_TTL_MINUTES,
    }),
  )
  return sendEmail(env, user.email, t.format('email.signInOtp.subject', { siteTitle: site.title }), html)
}

export async function sendSignInLink(
  env: EmailEnv,
  user: { name: string; email: string },
  link: string,
): Promise<SendResult> {
  const { site, t } = env
  const html = render(
    SignInLink({
      t,
      site,
      receiver: user.name,
      link,
      expiresMinutes: SIGNIN_LINK_TTL_MINUTES,
    }),
  )
  return sendEmail(env, user.email, t.format('email.signInLink.subject', { siteTitle: site.title }), html)
}

export async function sendTestMail(env: EmailEnv, to: string): Promise<SendResult> {
  const mail = env.bundle.mail?.mail
  if (mail === undefined) {
    throw new Error('Mail settings section is not configured')
  }
  const ready = checkMailReady(mail, { ignoreEnabled: true, locale: env.t.locale })
  if (!ready.ready) {
    log.warn('Test mail skipped', { to, reason: ready.reason })
    return { ok: false, reason: ready.reason, message: ready.message }
  }

  const { site, t } = env
  const subject = t.format('email.testMail.subject', { siteTitle: site.title })
  const sentAt = new Date().toISOString()
  const html = [
    `<p>${t.format('email.testMail.introPrefix')}<strong>${escapeHtml(site.title)}</strong>${t.format('email.testMail.introSuffix')}</p>`,
    `<p>${t.format('email.testMail.bodyOk')}</p>`,
    `<ul>`,
    `<li>${t.format('email.testMail.labelSite')}${escapeHtml(site.website)}</li>`,
    `<li>${t.format('email.testMail.labelSender')}${escapeHtml(mail.sender)}</li>`,
    `<li>${t.format('email.testMail.labelTriggered')}${sentAt}</li>`,
    `</ul>`,
  ].join('\n')

  const transport = buildTransport(mail, { forceEnabled: true, locale: t.locale })
  try {
    return await transport.send({ to, subject, html })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    log.error('Test mail send failed: transport error', { to, error })
    return { ok: false, reason: 'network', message }
  }
}
