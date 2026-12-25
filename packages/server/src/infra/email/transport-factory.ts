import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { ServerMessageId } from '@kobato/server/floor/i18n/messages/server/en-US'
import type { MailTransport } from '@kobato/server/infra/email/types'
type MailConfig = NonNullable<BlogSettingsBundle['mail']>['mail']

import { DEFAULT_LOCALE } from '@kobato/api/floor/i18n/locales'
import { MailgunTransport } from '@kobato/server/infra/email/transports/mailgun'
import { SmtpTransport } from '@kobato/server/infra/email/transports/smtp'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('email')

interface BuildTransportOptions {
  forceEnabled?: boolean
  locale?: AppLocale
}

interface TransportRegistryEntry {
  isReady(mail: MailConfig): boolean
  unconfiguredKey: ServerMessageId
  build(mail: MailConfig, opts?: BuildTransportOptions): MailTransport
}

export function mailReadinessMessage(key: ServerMessageId, locale: AppLocale): string {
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

export function checkMailTransportConfig(
  mail: MailConfig,
  options: { ignoreEnabled?: boolean; locale?: AppLocale } = {},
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

export function buildMailTransport(mail: MailConfig, opts: BuildTransportOptions = {}): MailTransport {
  return resolveTransportEntry(mail).build(mail, opts)
}

export type MailTransportResolverFn = (mail: MailConfig, options?: { forceEnabled?: boolean }) => MailTransport

export function createMailTransportResolver(override?: MailTransportResolverFn): MailTransportResolverFn {
  let cached: { transport: MailTransport; fingerprint: string } | null = null
  return (mail, options) => {
    const forceEnabled = options?.forceEnabled === true
    if (override !== undefined) {
      return override(mail, options)
    }
    const fingerprint = `${forceEnabled ? 'forced' : 'normal'}:${JSON.stringify(mail)}`
    if (cached?.fingerprint === fingerprint) {
      return cached.transport
    }
    const transport = buildMailTransport(mail, forceEnabled ? { forceEnabled: true } : {})
    cached = { transport, fingerprint }
    return transport
  }
}
