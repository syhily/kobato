import type { EmailEnv } from '@kobato/server/infra/email/env'
import type { SendOptions, SendResult } from '@kobato/server/infra/email/types'

import { type AppLocale } from '@kobato/api/floor/i18n/locales'
import { escapeHtml } from '@kobato/api/floor/sanitize/escape-html'
import { render } from '@kobato/server/infra/email/render'
import AuthorInvite from '@kobato/server/infra/email/templates/AuthorInvite'
import PasswordReset from '@kobato/server/infra/email/templates/PasswordReset'
import SignInLink from '@kobato/server/infra/email/templates/SignInLink'
import SignInOtp from '@kobato/server/infra/email/templates/SignInOtp'
import {
  buildMailTransport,
  checkMailTransportConfig,
  createMailTransportResolver,
} from '@kobato/server/infra/email/transport-factory'
type MailConfig = NonNullable<import('@kobato/api/floor/settings/types').BlogSettingsBundle['mail']>['mail']
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('email')

const OTP_TTL_MINUTES = 5
const SIGNIN_LINK_TTL_MINUTES = 15

const processResolveTransport = createMailTransportResolver()

export function checkMailReady(
  mail: MailConfig,
  options: { ignoreEnabled?: boolean; locale?: AppLocale } = {},
): { ready: true } | { ready: false; reason: 'disabled' | 'unconfigured'; message: string } {
  return checkMailTransportConfig(mail, options)
}

export async function sendEmail(
  env: EmailEnv,
  to: string,
  subject: string,
  html: string,
  options: { bcc?: string[] } = {},
): Promise<SendResult> {
  const mail = env.bundle.mail?.mail
  if (mail === undefined) {
    throw new Error('Mail settings section is not configured')
  }
  const transport = env.transport(mail)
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

  const mailWithEnabled = { ...mail, enabled: true }
  const transport =
    env.transport === processResolveTransport ? buildMailTransport(mailWithEnabled) : env.transport(mailWithEnabled)
  try {
    return await transport.send({ to, subject, html })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    log.error('Test mail send failed: transport error', { to, error })
    return { ok: false, reason: 'network', message }
  }
}
