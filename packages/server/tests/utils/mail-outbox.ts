import type { EmailMessage, MailTransport, SendOptions } from '@kobato/server/infra/email/types'

export interface OutboxMessage extends EmailMessage {
  bcc?: string[]
}

export interface MailOutbox {
  readonly messages: OutboxMessage[]
  readonly transport: MailTransport
  resolveTransport: import('@kobato/server/infra/email/transport-factory').MailTransportResolverFn
  clear(): void
  last(): OutboxMessage | undefined
  toAddresses(): string[]
}

export function createMailOutbox(): MailOutbox {
  const messages: OutboxMessage[] = []
  const transport: MailTransport = {
    name: 'memory-outbox',
    send: async (message, options?: SendOptions) => {
      messages.push({ ...message, ...(options?.bcc !== undefined ? { bcc: options.bcc } : {}) })
      return { ok: true }
    },
  }
  return {
    messages,
    transport,
    resolveTransport: () => transport,
    clear: () => {
      messages.length = 0
    },
    last: () => messages.at(-1),
    toAddresses: () => messages.map((m) => m.to),
  }
}
