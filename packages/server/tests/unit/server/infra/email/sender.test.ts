import type { EmailMessage, MailTransport, SendOptions, SendResult } from '@kobato/server/infra/email/types'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { requireEmailEnv } from '@kobato/server/infra/email/env'
import {
  checkMailReady,
  sendAuthorInvite,
  sendEmail,
  sendPasswordReset,
  sendSignInLink,
  sendSignInOtp,
  sendTestMail,
} from '@kobato/server/infra/email/sender'
import { createMailTransportResolver } from '@kobato/server/infra/email/transport-factory'
import { requireBlogSettingsBundle } from '@kobato/server/infra/settings-holder'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { beforeEach, describe, expect, it } from 'vitest'

function makeRecordingTransport(name: string) {
  const calls: Array<{ message: EmailMessage; options?: SendOptions }> = []
  let nextResult: SendResult = { ok: true }
  let nextThrow: Error | null = null
  const transport: MailTransport = {
    name,
    send: async (message, options) => {
      calls.push({ message, options })
      if (nextThrow !== null) {
        throw nextThrow
      }
      return nextResult
    },
  }
  return {
    transport,
    calls,
    setResult(result: SendResult) {
      nextResult = result
      nextThrow = null
    },
    setThrow(error: Error) {
      nextThrow = error
    },
    reset() {
      calls.length = 0
      nextResult = { ok: true }
      nextThrow = null
    },
  }
}

function smtpBundle(overrides: Partial<NonNullable<typeof TEST_BLOG_SETTINGS_BUNDLE.mail>['mail']> = {}) {
  return {
    ...TEST_BLOG_SETTINGS_BUNDLE,
    mail: {
      mail: {
        enabled: true,
        notificationEmails: true,
        sender: 'noreply@example.com',
        transport: 'smtp' as const,
        smtpHost: 'smtp.example.com',
        smtpPort: 587,
        smtpUser: 'user',
        smtpPass: 'pass',
        smtpSecure: false,
        smtpRequireTls: true,
        smtpRejectUnauthorized: true,
        mailgunDomain: '',
        mailgunApiKey: '',
        ...overrides,
      },
    },
  }
}

const smtpFake = makeRecordingTransport('smtp')
const mailgunFake = makeRecordingTransport('mailgun')
const builtConfigs: Array<Record<string, unknown>> = []
const builtTransports: string[] = []

beforeEach(() => {
  smtpFake.reset()
  mailgunFake.reset()
  builtConfigs.length = 0
  builtTransports.length = 0
  setBlogSettingsBundleForTests(smtpBundle())
})

function testEnv(settings: typeof TEST_BLOG_SETTINGS_BUNDLE = requireBlogSettingsBundle()) {
  const resolve = createMailTransportResolver((mail, opts) => {
    const entry = { ...mail, forceEnabled: opts?.forceEnabled }
    builtConfigs.push(entry)
    const fake = mail.transport === 'mailgun' ? mailgunFake : smtpFake
    builtTransports.push(fake.transport.name)
    return fake.transport
  })
  return requireEmailEnv(settings, resolve)
}

describe('infra/email/sender — checkMailReady readiness matrix', () => {
  type Mail = Parameters<typeof checkMailReady>[0]

  const fullyConfigured: Mail = {
    enabled: true,
    notificationEmails: true,
    sender: 's',
    transport: 'smtp',
    smtpHost: 'smtp.example.com',
    smtpPort: 587,
    smtpUser: 'u',
    smtpPass: 'p',
    smtpSecure: false,
    smtpRequireTls: true,
    smtpRejectUnauthorized: true,
    mailgunDomain: 'mg.example.com',
    mailgunApiKey: 'mg-key',
  }

  const cases: Array<{
    name: string
    mail: Mail
    options?: Parameters<typeof checkMailReady>[1]
    expected: { ready: true } | { ready: false; reason: 'disabled' | 'unconfigured' }
  }> = [
    {
      name: 'disabled when the master switch is off',
      mail: { ...fullyConfigured, enabled: false },
      expected: { ready: false, reason: 'disabled' },
    },
    {
      name: 'ready when disabled but test sends bypass the master switch',
      mail: { ...fullyConfigured, enabled: false },
      options: { ignoreEnabled: true },
      expected: { ready: true },
    },
    {
      name: 'smtp missing host',
      mail: { ...fullyConfigured, transport: 'smtp', smtpHost: '' },
      expected: { ready: false, reason: 'unconfigured' },
    },
    {
      name: 'smtp missing user',
      mail: { ...fullyConfigured, transport: 'smtp', smtpUser: '' },
      expected: { ready: false, reason: 'unconfigured' },
    },
    {
      name: 'smtp missing pass',
      mail: { ...fullyConfigured, transport: 'smtp', smtpPass: '' },
      expected: { ready: false, reason: 'unconfigured' },
    },
    {
      name: 'smtp missing sender',
      mail: { ...fullyConfigured, transport: 'smtp', sender: '' },
      expected: { ready: false, reason: 'unconfigured' },
    },
    { name: 'smtp fully configured', mail: { ...fullyConfigured, transport: 'smtp' }, expected: { ready: true } },
    {
      name: 'mailgun missing domain',
      mail: { ...fullyConfigured, transport: 'mailgun', mailgunDomain: '' },
      expected: { ready: false, reason: 'unconfigured' },
    },
    {
      name: 'mailgun missing apiKey',
      mail: { ...fullyConfigured, transport: 'mailgun', mailgunApiKey: '' },
      expected: { ready: false, reason: 'unconfigured' },
    },
    {
      name: 'mailgun missing sender',
      mail: { ...fullyConfigured, transport: 'mailgun', sender: '' },
      expected: { ready: false, reason: 'unconfigured' },
    },
    { name: 'mailgun fully configured', mail: { ...fullyConfigured, transport: 'mailgun' }, expected: { ready: true } },
  ]

  it.each(cases)('$name', ({ mail, options, expected }) => {
    const result = checkMailReady(mail, options)
    expect(result.ready).toBe(expected.ready)
    if (!result.ready && !expected.ready) {
      expect(result.reason).toBe(expected.reason)
    }
  })
})

describe('infra/email/sender — sendEmail', () => {
  it('delegates to the smtp transport by default', async () => {
    const result = await sendEmail(testEnv(), 'to@x.com', 'subj', '<p>hi</p>')
    expect(smtpFake.calls).toHaveLength(1)
    expect(mailgunFake.calls).toHaveLength(0)
    expect(builtConfigs[0]).toMatchObject({ transport: 'smtp', smtpHost: 'smtp.example.com', forceEnabled: undefined })
    expect(result.ok).toBe(true)
  })

  it('passes the stored TLS flags through to the smtp transport', async () => {
    const bundle = smtpBundle({ smtpRequireTls: false, smtpRejectUnauthorized: false })
    setBlogSettingsBundleForTests(bundle)
    const result = await sendEmail(testEnv(bundle), 'to@x.com', 'subj', '<p>hi</p>')
    expect(smtpFake.calls).toHaveLength(1)
    expect(builtConfigs[0]).toMatchObject({
      smtpHost: 'smtp.example.com',
      smtpPort: 587,
      smtpUser: 'user',
      smtpPass: 'pass',
      smtpSecure: false,
      smtpRequireTls: false,
      smtpRejectUnauthorized: false,
      sender: 'noreply@example.com',
    })
    expect(result.ok).toBe(true)
  })

  it('uses mailgun transport when transport is mailgun', async () => {
    const bundle = smtpBundle({
      transport: 'mailgun',
      sender: 'noreply@mg.example.com',
      smtpHost: '',
      mailgunDomain: 'mg.example.com',
      mailgunApiKey: 'mg-key',
    })
    setBlogSettingsBundleForTests(bundle)
    const result = await sendEmail(testEnv(bundle), 'to@x.com', 'subj', '<p>hi</p>')
    expect(mailgunFake.calls).toHaveLength(1)
    expect(builtConfigs[0]).toMatchObject({
      transport: 'mailgun',
      mailgunDomain: 'mg.example.com',
      mailgunApiKey: 'mg-key',
      sender: 'noreply@mg.example.com',
    })
    expect(result.ok).toBe(true)
  })

  it('passes bcc through when provided', async () => {
    await sendEmail(testEnv(), 'to@x.com', 'subj', '<p>hi</p>', { bcc: ['bcc@x.com'] })
    expect(smtpFake.calls[0].options).toMatchObject({ bcc: ['bcc@x.com'] })
  })

  it('default resolver caches transport instances by config fingerprint and rebuilds when config changes', () => {
    const resolver = createMailTransportResolver()
    const m = { ...TEST_BLOG_SETTINGS_BUNDLE.mail!.mail, enabled: true }
    const first = resolver(m)
    const second = resolver({ ...m })
    expect(second).toBe(first)
    const third = resolver({ ...m, smtpPort: m.smtpPort + 1 })
    expect(third).not.toBe(first)
    expect(resolver({ ...m }, { forceEnabled: true })).not.toBe(first)
  })
})

describe('infra/email/sender — rendered templates and subjects', () => {
  it('sends the invite with site title in subject and BCCs inviter when supplied', async () => {
    await sendAuthorInvite(testEnv(), { name: 'Bob', email: 'bob@x.com' }, 'https://link', 'Alice', 'alice@x.com')
    expect(smtpFake.calls).toHaveLength(1)
    expect(smtpFake.calls[0].message.to).toBe('bob@x.com')
    expect(smtpFake.calls[0].message.subject).toContain('邀请')
    expect(smtpFake.calls[0].options?.bcc).toEqual(['alice@x.com'])
  })

  it('sends the password reset, OTP and sign-in link emails with localized subjects', async () => {
    const env = testEnv()
    await sendPasswordReset(env, { name: 'Bob', email: 'bob@x.com' }, 'https://link')
    await sendSignInOtp(env, { name: 'Bob', email: 'bob@x.com' }, '123456')
    await sendSignInLink(env, { name: 'Bob', email: 'bob@x.com' }, 'https://link')
    expect(smtpFake.calls.map((c) => c.message.subject).some((s) => s.includes('密码重置'))).toBe(true)
    expect(smtpFake.calls.some((c) => c.message.subject.includes('验证码'))).toBe(true)
    expect(smtpFake.calls[2].message.html.length).toBeGreaterThan(0)
  })

  it('renders subjects and test-mail body in en-US when site locale is en-US', async () => {
    const bundle = smtpBundle()
    bundle.siteIdentity = { ...bundle.siteIdentity!, locale: 'en-US' }
    setBlogSettingsBundleForTests(bundle)
    const env = testEnv(bundle)
    const title = requireEmailEnv(bundle).site.title

    await sendAuthorInvite(env, { name: 'Bob', email: 'bob@x.com' }, 'https://link', 'Alice')
    await sendPasswordReset(env, { name: 'Bob', email: 'bob@x.com' }, 'https://link')
    await sendSignInOtp(env, { name: 'Bob', email: 'bob@x.com' }, '123456')
    await sendSignInLink(env, { name: 'Bob', email: 'bob@x.com' }, 'https://link')

    const subjects = smtpFake.calls.map((c) => c.message.subject)
    expect(subjects).toEqual([
      `${title}: Author invitation`,
      `${title}: Password reset`,
      `${title}: Sign-in verification code`,
      `${title}: Sign-in link`,
    ])

    await sendTestMail(env, 'to@x.com')
    const testMail = smtpFake.calls[smtpFake.calls.length - 1].message
    expect(testMail.subject).toBe(`${title}: Admin mail test`)
    expect(testMail.html).toContain('This is a mail delivery test from the')
    expect(testMail.html).toContain('the mail service is configured correctly')
    expect(testMail.html).toContain('Site:')
    expect(testMail.html).toContain('Sender:')
    expect(testMail.html).toContain('Triggered at (UTC):')
    expect(testMail.html).toContain(title)
  })

  it('localizes the readiness messages with the site locale', () => {
    const mail = { ...TEST_BLOG_SETTINGS_BUNDLE.mail!.mail, enabled: false }
    const disabled = checkMailReady(mail, { locale: 'en-US' })
    expect(disabled).toMatchObject({ ready: false, reason: 'disabled' })
    if (!disabled.ready) {
      expect(disabled.message).toBe('Mail sending is turned off in the admin panel')
    }

    const unconfigured = checkMailReady({ ...mail, enabled: true, smtpHost: '' }, { locale: 'en-US' })
    expect(unconfigured).toMatchObject({ ready: false, reason: 'unconfigured' })
    if (!unconfigured.ready) {
      expect(unconfigured.message).toBe(
        'The SMTP service is not fully configured (missing server address / username / password / sender)',
      )
    }
  })
})

describe('infra/email/sender — sendTestMail', () => {
  it('returns unconfigured when required fields are missing', async () => {
    const bundle = smtpBundle({ sender: '', smtpHost: '', smtpUser: '', smtpPass: '' })
    setBlogSettingsBundleForTests(bundle)
    const result = await sendTestMail(testEnv(bundle), 'to@x.com')
    expect(result.ok).toBe(false)
  })

  it('returns network error when transport throws', async () => {
    smtpFake.setThrow(new Error('timeout'))
    const result = await sendTestMail(testEnv(), 'to@x.com')
    expect(result).toMatchObject({ ok: false, reason: 'network' })
  })

  it('surfaces non-2xx transport result', async () => {
    smtpFake.setResult({ ok: false, reason: 'upstream', status: 422, message: '422 Unprocessable Entity' })
    const result = await sendTestMail(testEnv(), 'to@x.com')
    expect(result).toMatchObject({ ok: false, reason: 'upstream' })
  })

  it('forces enabled on the built transport so test sends bypass the master switch (real transport builder against SmtpCapture)', async () => {
    const bundle = smtpBundle({ enabled: false })
    setBlogSettingsBundleForTests(bundle)
    const result = await sendTestMail(testEnv(bundle), 'to@x.com')
    expect(builtConfigs[0]).toMatchObject({ enabled: true, forceEnabled: true })
    expect(result.ok).toBe(true)
  })

  it('routes mailgun config to mailgun builder', async () => {
    const bundle = smtpBundle({
      transport: 'mailgun',
      sender: 'noreply@mg.example.com',
      smtpHost: '',
      mailgunDomain: 'mg.example.com',
      mailgunApiKey: 'mg-key',
    })
    setBlogSettingsBundleForTests(bundle)
    await sendTestMail(testEnv(bundle), 'to@x.com')
    expect(mailgunFake.calls).toHaveLength(1)
    expect(builtTransports).toEqual(['mailgun'])
  })
})
