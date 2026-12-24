import { isValidIp, matchesTrustedProxy } from '@kobato/api/floor/auth/trusted-proxy'
import { isRecord } from '@kobato/api/floor/utils/type-guards'

function sanitizeIp(raw: string): string | null {
  const trimmed = raw.trim()
  return isValidIp(trimmed) ? trimmed : null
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

export function getClientAddress(request: Request, directIp?: string, trustedProxies: readonly string[] = []): string {
  if (directIp === undefined) {
    return 'unknown'
  }
  const base = directIp

  if (!isLoopbackAddress(base) && !matchesTrustedProxy(base, trustedProxies)) {
    return base
  }

  const cfIp = request.headers.get('cf-connecting-ip')
  if (cfIp) {
    const sanitized = sanitizeIp(cfIp)
    if (sanitized) {
      return sanitized
    }
  }

  const realIp = request.headers.get('x-real-ip')
  if (realIp) {
    const sanitized = sanitizeIp(realIp)
    if (sanitized) {
      return sanitized
    }
  }

  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const hops = forwarded.split(',').map((h) => h.trim())
    for (let i = hops.length - 1; i >= 0; i--) {
      const sanitized = sanitizeIp(hops[i]!)
      if (sanitized) {
        return sanitized
      }
    }
  }

  return base
}

export function getDirectRemoteAddress(c: { env?: unknown }): string | undefined {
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
