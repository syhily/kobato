import { createKobatoClient } from '@kobato/api/client/create-client'
import { useInsertionEffect } from 'react'

const csrfStore: { token: string | null } = { token: null }

export function setCsrfToken(token: string) {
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

export const orpc = createKobatoClient({
  url: () => `${globalThis.location?.origin ?? 'http://localhost'}/rpc`,
  getHeaders: () => {
    const headers: Record<string, string> = {}
    if (csrfStore.token) {
      headers['X-CSRF-Token'] = csrfStore.token
    }
    return headers
  },
})
