import type { MailLoaderShape } from '@kobato/api/floor/settings/sections/mail'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, describe, expect, it, vi } from 'vitest'

typedQueryMocks()

const settingsContextMod = await import('@kobato/sdk/document/blog-settings-context')
vi.spyOn(settingsContextMod, 'useSiteIdentity').mockImplementation(
  testFixture<typeof settingsContextMod.useSiteIdentity>(() => ({
    author: { email: 'admin@example.com' },
  })),
)

afterAll(() => {
  vi.restoreAllMocks()
})

const { MailForm } = await import('@/ui/settings/mail/MailForm')

const baseMail: MailLoaderShape = {
  mail: {
    enabled: false,
    notificationEmails: true,
    sender: 'noreply@example.com',
    transport: 'smtp',
    smtpHost: '',
    smtpPort: 587,
    smtpUser: '',
    smtpPassMask: null,
    smtpSecure: true,
    smtpRequireTls: true,
    smtpRejectUnauthorized: true,
    mailgunDomain: '',
    mailgunApiKeyMask: null,
  },
}

function mailWithTransport(transport: 'smtp' | 'mailgun'): MailLoaderShape {
  return { mail: { ...baseMail.mail, transport } }
}

describe('ui/admin/settings/mail/MailForm', () => {
  it('renders the sender field exactly once regardless of transport', () => {
    for (const transport of ['smtp', 'mailgun'] as const) {
      const html = renderToStaticMarkup(wrapWithI18n(<MailForm mail={mailWithTransport(transport)} />))
      const senderMatches = html.match(/id="mail-sender"/g) ?? []
      expect(senderMatches.length, `transport=${transport}`).toBe(1)
    }
  })

  it('does not render a sender input inside transport cards', () => {
    const smtpHtml = renderToStaticMarkup(wrapWithI18n(<MailForm mail={mailWithTransport('smtp')} />))
    expect(smtpHtml).not.toContain('id="mail-smtp-sender"')
    expect(smtpHtml).not.toContain('id="mail-mailgun-sender"')

    const mailgunHtml = renderToStaticMarkup(wrapWithI18n(<MailForm mail={mailWithTransport('mailgun')} />))
    expect(mailgunHtml).not.toContain('id="mail-mailgun-sender"')
    expect(mailgunHtml).not.toContain('id="mail-smtp-sender"')
  })
})
