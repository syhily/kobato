import { BACKUP_FILE_MAX_BYTES } from '@kobato/api/contracts/account/setup'
import { TUS_VERSION } from '@kobato/api/contracts/primitives'
import { describe, expect, it } from 'vitest'

import {
  applyTusResponseHeaders,
  isTusPath,
  matchesTusBase,
  withTusResponseHeaders,
} from '../../../../../src/http/middlewares/tus-response'

const ADMIN_BASE = '/rpc/tus/admin'

function immutableHeaders(headers: Record<string, string>): Headers {
  const locked = new Headers(headers)
  const refuse = (): never => {
    throw new TypeError('this response refuses header mutation')
  }
  return new Proxy(locked, {
    get(target, property) {
      if (property === 'set' || property === 'append' || property === 'delete') {
        return refuse
      }
      const value: unknown = Reflect.get(target, property, target)
      return callable(value) ? value.bind(target) : value
    },
  })
}

function callable(value: unknown): value is (...args: unknown[]) => unknown {
  return typeof value === 'function'
}

function responseWithLockedHeaders(init: {
  status: number
  body?: string
  headers?: Record<string, string>
}): Response {
  const response = new Response(init.body ?? null, { status: init.status, headers: init.headers })
  Object.defineProperty(response, 'headers', { get: () => immutableHeaders(init.headers ?? {}) })
  return response
}

describe('matchesTusBase', () => {
  it.each([
    [ADMIN_BASE, true],
    ['/rpc/tus/admin/0123456789abcdef0123456789abcdef0123', true],
    ['/rpc/tus/administration', false],
    ['/rpc/admin/uploads/create', false],
  ] as ReadonlyArray<[string, boolean]>)('answers %s with %s', (pathname, expected) => {
    expect(matchesTusBase(pathname, ADMIN_BASE)).toBe(expected)
  })
})

describe('isTusPath', () => {
  it('recognises both tus base paths and their descendants', () => {
    expect(isTusPath('/rpc/tus/admin')).toBe(true)
    expect(isTusPath('/rpc/tus/admin/0123456789abcdef0123456789abcdef0123')).toBe(true)
    expect(isTusPath('/rpc/tus/account/setup')).toBe(true)
    expect(isTusPath('/rpc/tus/account/setup/0123456789abcdef0123456789abcdef0123')).toBe(true)
    expect(isTusPath('/rpc/tus/account')).toBe(false)
    expect(isTusPath('/rpc/admin/uploads/create')).toBe(false)
  })
})

describe('applyTusResponseHeaders', () => {
  it('adds the capability headers to a successful OPTIONS response', () => {
    const headers = new Headers()

    applyTusResponseHeaders(headers, 'OPTIONS', 204)

    expect(headers.get('Tus-Version')).toBe(TUS_VERSION)
    expect(headers.get('Tus-Extension')).toBe('termination,expiration')
    expect(headers.get('Tus-Max-Size')).toBe(String(BACKUP_FILE_MAX_BYTES))
    expect(headers.get('Tus-Resumable')).toBeNull()
  })

  it('leaves a failed OPTIONS response without any tus header', () => {
    const headers = new Headers()

    applyTusResponseHeaders(headers, 'OPTIONS', 503)

    expect(headers.get('Tus-Version')).toBeNull()
    expect(headers.get('Tus-Extension')).toBeNull()
    expect(headers.get('Tus-Max-Size')).toBeNull()
    expect(headers.get('Tus-Resumable')).toBeNull()
  })

  it('keeps capability values that a successful OPTIONS response already carries', () => {
    const headers = new Headers({ 'Tus-Version': '0.2.2' })

    applyTusResponseHeaders(headers, 'OPTIONS', 204)

    expect(headers.get('Tus-Version')).toBe('0.2.2')
    expect(headers.get('Tus-Extension')).toBe('termination,expiration')
  })

  it('gives every non-OPTIONS response Tus-Resumable regardless of status', () => {
    for (const status of [200, 401, 413, 503]) {
      const headers = new Headers()
      applyTusResponseHeaders(headers, 'PATCH', status)
      expect(headers.get('Tus-Resumable')).toBe(TUS_VERSION)
    }
  })
})

describe('withTusResponseHeaders', () => {
  it('decorates a mutable response in place and returns the same response', () => {
    const response = new Response(null, { status: 204 })

    const decorated = withTusResponseHeaders(response, 'PATCH')

    expect(decorated).toBe(response)
    expect(decorated.headers.get('Tus-Resumable')).toBe(TUS_VERSION)
  })

  it('rebuilds an immutable response from the decorated headers with its status and body kept', async () => {
    const response = responseWithLockedHeaders({ status: 413, body: 'kept', headers: { 'X-Request-Id': 'req-1' } })

    const decorated = withTusResponseHeaders(response, 'PATCH')

    expect(decorated).not.toBe(response)
    expect(decorated.status).toBe(413)
    expect(await decorated.text()).toBe('kept')
    expect(decorated.headers.get('Tus-Resumable')).toBe(TUS_VERSION)
    expect(decorated.headers.get('X-Request-Id')).toBe('req-1')
  })

  it('rebuilds a successful immutable OPTIONS response with the capability headers', async () => {
    const response = responseWithLockedHeaders({ status: 204 })

    const decorated = withTusResponseHeaders(response, 'OPTIONS')

    expect(decorated.status).toBe(204)
    expect(decorated.headers.get('Tus-Version')).toBe(TUS_VERSION)
    expect(decorated.headers.get('Tus-Extension')).toBe('termination,expiration')
    expect(decorated.headers.get('Tus-Max-Size')).toBe(String(BACKUP_FILE_MAX_BYTES))
  })

  it('rebuilds a failed immutable OPTIONS response without any tus header', async () => {
    const response = responseWithLockedHeaders({ status: 503, body: 'gate' })

    const decorated = withTusResponseHeaders(response, 'OPTIONS')

    expect(decorated.status).toBe(503)
    expect(decorated.headers.get('Tus-Version')).toBeNull()
    expect(decorated.headers.get('Tus-Resumable')).toBeNull()
  })
})
