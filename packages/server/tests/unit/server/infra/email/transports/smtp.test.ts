import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { sendMailMock, createTransportMock } = vi.hoisted(() => {
  const sendMail = vi.fn<(mail: Record<string, unknown>) => Promise<{ messageId: string }>>()
  return {
    sendMailMock: sendMail,
    createTransportMock: vi.fn<(options: unknown) => { sendMail: typeof sendMail }>(() => ({ sendMail })),
  }
})

vi.mock('nodemailer', () => ({
  default: { createTransport: createTransportMock },
}))

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'

import type { SmtpConfig } from '../../../../../../src/infra/email/transports/smtp'

import { SmtpTransport } from '../../../../../../src/infra/email/transports/smtp'

const baseConfig: SmtpConfig = {
  enabled: true,
  host: 'smtp.example.com',
  port: 587,
  user: 'postmaster',
  pass: 'SECRET',
  sender: 'noreply@example.com',
  secure: false,
}

beforeEach(() => {
  sendMailMock.mockReset()
  createTransportMock.mockClear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('SmtpTransport', () => {
  describe('skip branches', () => {
    it('returns reason=disabled without calling sendMail when enabled=false', async () => {
      const transport = new SmtpTransport({ ...baseConfig, enabled: false })

      const result = await transport.send({ to: 'to@example.com', subject: 'hi', html: '<p/>' })

      expect(result.ok).toBe(false)
      if (result.ok === false) {
        expect(result.reason).toBe('disabled')
        expect(result.message).toContain('关闭')
      }
      expect(sendMailMock).not.toHaveBeenCalled()
    })

    it('returns reason=unconfigured when host is missing', async () => {
      const transport = new SmtpTransport({ ...baseConfig, host: '' })

      const result = await transport.send({ to: 'to@example.com', subject: 'hi', html: '<p/>' })

      expect(result.ok).toBe(false)
      if (result.ok === false) {
        expect(result.reason).toBe('unconfigured')
        expect(result.message).toContain('SMTP')
      }
      expect(sendMailMock).not.toHaveBeenCalled()
    })

    it('returns reason=unconfigured when user is missing', async () => {
      const transport = new SmtpTransport({ ...baseConfig, user: '' })

      const result = await transport.send({ to: 'to@example.com', subject: 'hi', html: '<p/>' })

      expect(result.ok).toBe(false)
      if (result.ok === false) {
        expect(result.reason).toBe('unconfigured')
      }
      expect(sendMailMock).not.toHaveBeenCalled()
    })

    it('returns reason=unconfigured when pass is missing', async () => {
      const transport = new SmtpTransport({ ...baseConfig, pass: '' })

      const result = await transport.send({ to: 'to@example.com', subject: 'hi', html: '<p/>' })

      expect(result.ok).toBe(false)
      if (result.ok === false) {
        expect(result.reason).toBe('unconfigured')
      }
      expect(sendMailMock).not.toHaveBeenCalled()
    })
  })

  describe('happy path', () => {
    it('calls nodemailer sendMail with from/to/bcc/subject/html and returns ok=true', async () => {
      sendMailMock.mockResolvedValueOnce({ messageId: '<1@example.com>' })
      const transport = new SmtpTransport(baseConfig)

      const result = await transport.send(
        { to: 'to@example.com', subject: 'hi', html: '<p>body</p>' },
        { bcc: ['audit@example.com'] },
      )

      expect(result.ok).toBe(true)
      expect(sendMailMock).toHaveBeenCalledOnce()
      const payload = sendMailMock.mock.calls[0][0]
      expect(payload.from).toBe('noreply@example.com')
      expect(payload.to).toBe('to@example.com')
      expect(payload.bcc).toEqual(['audit@example.com'])
      expect(payload.subject).toBe('hi')
      expect(payload.html).toBe('<p>body</p>')
    })

    it('omits bcc from the payload when the option is absent', async () => {
      sendMailMock.mockResolvedValueOnce({ messageId: '<1@example.com>' })
      const transport = new SmtpTransport(baseConfig)

      await transport.send({ to: 'to@example.com', subject: 'hi', html: '<p/>' })

      const payload = sendMailMock.mock.calls[0][0]
      expect(payload.bcc).toBeUndefined()
    })
  })

  describe('failure branches', () => {
    it('surfaces a nodemailer throw as reason=network with the error message', async () => {
      sendMailMock.mockRejectedValueOnce(new Error('connect ECONNREFUSED'))
      const transport = new SmtpTransport(baseConfig)

      const result = await transport.send({ to: 'to@example.com', subject: 'hi', html: '<p/>' })

      expect(result.ok).toBe(false)
      if (result.ok === false && result.reason === 'network') {
        expect(result.message).toContain('ECONNREFUSED')
      } else {
        throw new Error(`expected reason=network, got ${JSON.stringify(result)}`)
      }
    })
  })

  it('exposes name=smtp', () => {
    const transport = new SmtpTransport(baseConfig)
    expect(transport.name).toBe('smtp')
  })

  describe('transport options', () => {
    it('defaults requireTLS and tls.rejectUnauthorized to true', () => {
      new SmtpTransport(baseConfig)
      expect(createTransportMock).toHaveBeenCalledTimes(1)
      const options = unsafeCast<{
        requireTLS?: unknown
        tls?: { rejectUnauthorized?: unknown }
      }>(createTransportMock.mock.calls[0][0])
      expect(options.requireTLS).toBe(true)
      expect(options.tls).toEqual({ rejectUnauthorized: true })
    })

    it('respects explicit requireTls=false and rejectUnauthorized=false', () => {
      new SmtpTransport({ ...baseConfig, requireTls: false, rejectUnauthorized: false })
      expect(createTransportMock).toHaveBeenCalledTimes(1)
      const options = unsafeCast<{
        requireTLS?: unknown
        tls?: { rejectUnauthorized?: unknown }
      }>(createTransportMock.mock.calls[0][0])
      expect(options.requireTLS).toBe(false)
      expect(options.tls).toEqual({ rejectUnauthorized: false })
    })
  })
})
