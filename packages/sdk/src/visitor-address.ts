import { getClientAddress } from '@kobato/api/client/client-address'
import { isRecord } from '@kobato/api/floor/utils/type-guards'

export function getDirectRemoteAddress(c: { env: unknown }): string | undefined {
  if (!isRecord(c.env)) {
    return undefined
  }
  const env = c.env
  const server = isRecord(env.server) ? env.server : undefined
  const incoming = isRecord(env.incoming)
    ? env.incoming
    : server && isRecord(server.incoming)
      ? server.incoming
      : undefined
  const socket = incoming && isRecord(incoming.socket) ? incoming.socket : undefined
  if (!socket) {
    return undefined
  }
  if (typeof socket.remoteAddress === 'string') {
    return socket.remoteAddress
  }
  if (typeof socket.remotePort === 'number') {
    return `port:${socket.remotePort}`
  }
  return undefined
}

export function isLoopbackAddress(ip: string): boolean {
  if (ip === '127.0.0.1' || ip === '::1') {
    return true
  }
  if (ip.startsWith('127.') && ip.split('.').length === 4) {
    return true
  }
  if (ip.startsWith('::ffff:127.')) {
    return true
  }
  return false
}

export function visitorAddress(
  request: Request,
  directPeer: string | undefined,
  trustedProxies: readonly string[],
): string | undefined {
  if (directPeer === undefined) {
    return undefined
  }
  return getClientAddress(request, directPeer, trustedProxies)
}
