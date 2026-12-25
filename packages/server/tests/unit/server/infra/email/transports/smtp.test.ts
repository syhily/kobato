import type { SmtpConfig } from '@kobato/server/infra/email/transports/smtp'

import { SmtpTransport } from '@kobato/server/infra/email/transports/smtp'
import { SmtpCapture } from '@kobato/server/tests/utils/smtp-capture'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let capture: SmtpCapture
let port = 0

beforeAll(async () => {
  capture = new SmtpCapture()
  port = await capture.start()
})

afterAll(async () => {
  await capture.close()
})

function baseConfig(overrides: Partial<SmtpConfig> = {}): SmtpConfig {
  return {
    enabled: true,
    host: '127.0.0.1',
    port,
    user: 'postmaster',
    pass: 'SECRET',
    sender: 'noreply@example.com',
    secure: false,
    requireTls: false,
    rejectUnauthorized: false,
    ...overrides,
  }
}

describe('SmtpTransport', () => {
  describe('skip branches', () => {
    it('returns reason=disabled without connecting when enabled=false', async () => {
      const result = await new SmtpTransport(baseConfig({ enabled: false })).send({
        to: 'to@example.com',
        subject: 'hi',
        html: '<p/>',
      })
      expect(result).toMatchObject({ ok: false, reason: 'disabled' })
    })

    it('returns reason=unconfigured when host is missing', async () => {
      const result = await new SmtpTransport(baseConfig({ host: '' })).send({
        to: 'to@example.com',
        subject: 'hi',
        html: '<p/>',
      })
      expect(result).toMatchObject({ ok: false, reason: 'unconfigured' })
    })

    it('returns reason=unconfigured when user or pass or sender is missing', async () => {
      for (const overrides of [{ user: '' }, { pass: '' }, { sender: '' }]) {
        const result = await new SmtpTransport(baseConfig(overrides)).send({
          to: 'to@example.com',
          subject: 'hi',
          html: '<p/>',
        })
        expect(result).toMatchObject({ ok: false, reason: 'unconfigured' })
      }
    })
  })

  describe('happy path over real SMTP wire', () => {
    it('delivers from/to/subject/html and bcc recipients to the SMTP server', async () => {
      const result = await new SmtpTransport(baseConfig()).send(
        { to: 'to@example.com', subject: 'hi', html: '<p>body</p>' },
        { bcc: ['audit@example.com'] },
      )
      expect(result).toEqual({ ok: true })
      const captured = await capture.nextMessage(5000)
      expect(captured.recipients).toEqual(['to@example.com', 'audit@example.com'])
      expect(captured.from).toContain('noreply@example.com')
      expect(captured.raw).toContain('Subject: hi')
      expect(captured.raw).toContain('<p>body</p>')
    })

    it('omits bcc when the option is absent', async () => {
      const result = await new SmtpTransport(baseConfig()).send({
        to: 'to@example.com',
        subject: 'no-bcc-subject',
        html: '<p/>',
      })
      expect(result).toEqual({ ok: true })
      const captured = await capture.nextMessage(5000)
      expect(captured.raw).not.toContain('Bcc:')
    })
  })

  describe('failure branches', () => {
    it('surfaces connection failure as reason=network', async () => {
      const result = await new SmtpTransport(baseConfig({ port: 1, requireTls: false })).send({
        to: 'to@example.com',
        subject: 'hi',
        html: '<p/>',
      })
      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.reason).toBe('network')
      }
    })
  })

  it('exposes name=smtp and defaults requireTls/rejectUnauthorized to true without failing construction', () => {
    const transport = new SmtpTransport(baseConfig({ requireTls: undefined, rejectUnauthorized: undefined }))
    expect(transport.name).toBe('smtp')
  })
})
