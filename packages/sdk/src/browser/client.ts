import type { KobatoFetch } from '@kobato/api/client/create-client'

import { createKobatoClient } from '@kobato/api/client/create-client'
import { useInsertionEffect } from 'react'

export interface BrowserClientOptions {
  url?: string | (() => string)
  fetch?: KobatoFetch
  getCsrfToken?: () => string | null
}

export function createBrowserClient(options: BrowserClientOptions = {}) {
  const readToken = options.getCsrfToken ?? getCsrfToken
  return createKobatoClient({
    url: options.url ?? (() => `${globalThis.location?.origin ?? 'http://localhost'}/rpc`),
    fetch: options.fetch,
    getHeaders: () => {
      const token = readToken()
      return token ? { 'X-CSRF-Token': token } : {}
    },
  })
}

const csrfStore: { token: string | null } = { token: null }

export function setCsrfToken(token: string): void {
  csrfStore.token = token
}

export function getCsrfToken(): string | null {
  return csrfStore.token
}

export function useCsrfTokenSync(token: string | undefined): void {
  useInsertionEffect(() => {
    if (token !== undefined) {
      setCsrfToken(token)
    }
  }, [token])
}

export const orpc = createBrowserClient()
