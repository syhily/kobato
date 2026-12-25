import { createKobatoClient } from '@kobato/api/client/create-client'
import { createApiApp } from '@kobato/server/http/app'
import { createKobatoApp } from '@kobato/server/http/kobato-app'

export interface LoopbackFetchOptions {
  peerAddress?: string
}

interface SocketBindings {
  server: { incoming: { socket: { remoteAddress: string } } }
}

interface FetchApp {
  fetch: (request: Request, env?: SocketBindings) => Response | Promise<Response>
}

export function createLoopbackFetch(app: FetchApp, options: LoopbackFetchOptions = {}): typeof globalThis.fetch {
  const peerAddress = options.peerAddress ?? '127.0.0.1'
  return async (input, init) => {
    const request = input instanceof Request ? new Request(input, init) : new Request(input, init)
    const response = await app.fetch(request, {
      server: { incoming: { socket: { remoteAddress: peerAddress } } },
    })
    return response
  }
}

export function createTestApiApp() {
  return createKobatoApp({
    mount: (app) => app.route('/', createApiApp()),
  })
}

export interface LoopbackBackend {
  app: ReturnType<typeof createTestApiApp>
  fetch: typeof globalThis.fetch
  client: ReturnType<typeof createKobatoClient>
  cookies: Map<string, string>
  csrfToken: string | null
  setCsrfToken(token: string | null): void
  reset(): void
}

export function createLoopbackBackend(options: LoopbackFetchOptions = {}): LoopbackBackend {
  const app = createTestApiApp()
  const innerFetch = createLoopbackFetch(app, options)
  const cookies = new Map<string, string>()
  const state: { csrfToken: string | null } = { csrfToken: null }

  const fetchWithJar: typeof globalThis.fetch = async (input, init) => {
    const base = input instanceof Request ? new Request(input, init) : new Request(input, init)
    const headers = new Headers(base.headers)
    if (cookies.size > 0 && !headers.has('cookie')) {
      headers.set('cookie', [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; '))
    }
    if (state.csrfToken !== null && !headers.has('x-csrf-token')) {
      headers.set('x-csrf-token', state.csrfToken)
    }
    const method = (init?.method ?? base.method).toUpperCase()
    const response = await innerFetch(new Request(base, { method, headers }))
    for (const setCookie of response.headers.getSetCookie()) {
      const pair = setCookie.split(';')[0]
      const eq = pair.indexOf('=')
      if (eq === -1) {
        continue
      }
      const name = pair.slice(0, eq).trim()
      const value = pair.slice(eq + 1).trim()
      if (value === '' || /Max-Age=0\b/i.test(setCookie)) {
        cookies.delete(name)
      } else {
        cookies.set(name, value)
      }
    }
    return response
  }

  const client = createKobatoClient({
    url: 'http://loopback.test/rpc',
    fetch: fetchWithJar,
    getHeaders: () => (state.csrfToken !== null ? { 'X-CSRF-Token': state.csrfToken } : {}),
  })

  return {
    app,
    fetch: fetchWithJar,
    client,
    cookies,
    get csrfToken() {
      return state.csrfToken
    },
    set csrfToken(value: string | null) {
      state.csrfToken = value
    },
    setCsrfToken(token: string | null) {
      state.csrfToken = token
    },
    reset() {
      cookies.clear()
      state.csrfToken = null
    },
  }
}
