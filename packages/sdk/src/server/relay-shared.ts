import type { KobatoServerClient } from '@kobato/api/client/create-server-client'
import type { KobatoHonoOptions } from '@kobato/sdk/server/options'
import type { Context } from 'hono'
import type { BlankEnv } from 'hono/types'

import { getDirectRemoteAddress, visitorAddress } from '@kobato/api/client/client-address'
import { createKobatoServerClient } from '@kobato/api/client/create-server-client'

type RelayClientOptions = Pick<KobatoHonoOptions, 'kobatoRpcUrl' | 'trustedProxies'>

export function createRelayClient<E extends BlankEnv>(
  c: Context<E>,
  options: RelayClientOptions,
): KobatoServerClient['client'] {
  const clientAddress = visitorAddress(c.req.raw, getDirectRemoteAddress(c), options.trustedProxies)
  return createKobatoServerClient({
    url: options.kobatoRpcUrl,
    request: c.req.raw,
    clientAddress,
  }).client
}

export async function readCappedBody(raw: Request, maxBytes: number): Promise<{ body: string; oversized: boolean }> {
  const stream = raw.body
  if (stream === null) {
    return { body: '', oversized: false }
  }
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  const chunks: string[] = []
  let received = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      received += value.byteLength
      if (received > maxBytes) {
        try {
          await reader.cancel()
        } catch {}
        return { body: '', oversized: true }
      }
      chunks.push(decoder.decode(value, { stream: true }))
    }
  } finally {
    reader.releaseLock()
  }
  chunks.push(decoder.decode())
  return { body: chunks.join(''), oversized: false }
}
