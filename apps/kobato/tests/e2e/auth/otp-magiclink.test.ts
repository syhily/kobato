import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { e2eEnv } from '@kobato/pack/instance/client/e2e-env'
import { SuiteClient } from '@kobato/pack/instance/client/http'
import { SmtpCapture, extractMagicLinkPath, extractOtpCode } from '@kobato/server/tests/utils/smtp-capture'
import process from 'node:process'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const env = e2eEnv()

function e2eDatabasePath(): string {
  const path = process.env.KOBATO_E2E_DATABASE
  if (!path) {
    throw new Error('KOBATO_E2E_DATABASE is not set — run the suite via pnpm run dist:e2e')
  }
  return path
}

function setLoginMethod(method: 'password' | 'magic-link'): void {
  const db = new DatabaseSync(e2eDatabasePath())
  try {
    db.prepare(`UPDATE "user" SET "login_method" = ? WHERE "email" = ?`).run(method, env.adminEmail)
  } finally {
    db.close()
  }
}

const capture = new SmtpCapture()

let mailSession: { client: SuiteClient; csrf: string } | null = null

async function assertAdminSession(client: SuiteClient): Promise<void> {
  await client.adminCsrf()
}

beforeAll(async () => {
  const port = await capture.start()

  const admin = new SuiteClient(env.baseUrl, { timeoutMs: null })
  const { flow } = await admin.login({ email: env.adminEmail, password: env.adminPassword })
  expect(flow.type, `login answered ${flow.type}: ${flow.message ?? '(no message)'}`).toBe('redirect')
  const csrfToken = await admin.adminCsrf()
  mailSession = { client: admin, csrf: csrfToken }
  const updatedAnswer = await admin.rpc(
    '/admin/settings/update',
    {
      section: 'mail',
      payload: {
        mail: {
          enabled: true,
          transport: 'smtp',
          smtpHost: '127.0.0.1',
          smtpPort: port,
          smtpUser: 'e2e',
          smtpPass: 'e2e-capture',
          smtpSecure: false,
          smtpRequireTls: false,
          smtpRejectUnauthorized: false,
          sender: 'noreply@kobato.local',
        },
      },
    },
    { csrfToken },
  )
  expect(updatedAnswer.status).toBe(200)
})

afterAll(async () => {
  try {
    if (mailSession !== null) {
      await mailSession.client.rpc(
        '/admin/settings/update',
        { section: 'mail', payload: { mail: { enabled: false } } },
        { csrfToken: mailSession.csrf },
      )
    }
  } finally {
    await capture.close()
  }
}, 30_000)

describe('OTP signin (HTTP e2e)', () => {
  it('password login stages an OTP, the mailed code completes the signin', async () => {
    const client = new SuiteClient(env.baseUrl, { timeoutMs: null })
    const { flow } = await client.login({ email: env.adminEmail, password: env.adminPassword })

    expect(flow.type, `login answered ${flow.type}: ${flow.message ?? '(no message)'}`).toBe('redirect')
    expect(flow.to).toContain('action=verifyotp')

    const mail = await capture.nextMessage()
    expect(mail.to).toContain(env.adminEmail)
    const code = extractOtpCode(mail)

    const csrfToken = await client.bootstrapCsrf()
    const verifiedAnswer = await client.rpc<{ type: string; to?: string }>(
      '/account/auth/otpVerify',
      { code, redirectTo: '/admin' },
      { csrfToken },
    )
    expect(verifiedAnswer.status).toBe(200)
    const verified = await verifiedAnswer.json()
    expect(verified.type).toBe('redirect')
    expect(verified.to).toBe('/admin')
    expect(client.cookieHeader()).toContain('__session=')

    const admin = await client.get('/admin')
    expect(admin.status).toBe(200)

    await assertAdminSession(client)
  })
})

describe('magic-link signin (HTTP e2e)', () => {
  it('identify sends the link, the mailed token signs in exactly once', async () => {
    setLoginMethod('magic-link')
    try {
      const client = new SuiteClient(env.baseUrl, { timeoutMs: null })
      const csrfToken = await client.bootstrapCsrf()

      const identifiedAnswer = await client.rpc<{ kind: string; message?: string }>(
        '/account/auth/identify',
        { email: env.adminEmail, redirectTo: '/admin' },
        { csrfToken },
      )
      expect(identifiedAnswer.status).toBe(200)
      const identified = await identifiedAnswer.json()
      expect(identified.kind).toBe('magic-link-sent')

      const mail = await capture.nextMessage()
      expect(mail.to).toContain(env.adminEmail)
      const linkPath = extractMagicLinkPath(mail)
      const token = new URLSearchParams(linkPath.slice(linkPath.indexOf('?'))).get('token')
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)

      const status = await client.get(
        `/rpc/account/auth/status?data=${encodeURIComponent(JSON.stringify({ json: { action: 'magiclink', token } }))}`,
        { headers: { 'x-csrf-token': csrfToken } },
      )
      expect(status.status).toBe(200)
      const statusEnvelope: unknown = await status.json()
      const statusJson = isRecord(statusEnvelope) && isRecord(statusEnvelope.json) ? statusEnvelope.json : null
      expect(statusJson?.kind).toBe('view')
      expect(statusJson?.action).toBe('magiclink')
      expect(statusJson?.magicToken).toBe(token)

      const consumedAnswer = await client.rpc<{ type: string; to?: string }>(
        '/account/auth/magicLink',
        { token, redirectTo: '/admin' },
        { csrfToken },
      )
      expect(consumedAnswer.status).toBe(200)
      const consumed = await consumedAnswer.json()
      expect(consumed.type).toBe('redirect')
      expect(consumed.to).toBe('/admin')
      expect(client.cookieHeader()).toContain('__session=')

      const adminPage = await client.get('/admin')
      expect(adminPage.status).toBe(200)

      await assertAdminSession(client)

      const anonymous = new SuiteClient(env.baseUrl, { timeoutMs: null })
      const anonCsrf = await anonymous.bootstrapCsrf()
      const replayAnswer = await anonymous.rpc<{ type: string; message?: string }>(
        '/account/auth/magicLink',
        { token, redirectTo: '/admin' },
        { csrfToken: anonCsrf },
      )
      expect(replayAnswer.status).toBe(200)
      const replay = await replayAnswer.json()
      expect(replay.type).toBe('error')
      expect(replay.message).toContain('invalid or has expired')
    } finally {
      setLoginMethod('password')
    }
  })
})
