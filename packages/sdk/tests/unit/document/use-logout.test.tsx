// @vitest-environment happy-dom

import type { DocumentFacts } from '@kobato/sdk/document/document-facts-context'
import type { ReactNode } from 'react'

import { setCsrfToken } from '@kobato/sdk/browser/client'
import { DocumentFactsProvider } from '@kobato/sdk/document/document-facts-context'
import { useLogout } from '@kobato/sdk/document/use-logout'
import { installStubKobatoFetch } from '@kobato/sdk/testing/stub-kobato'
import { documentFactsFor } from '@kobato/sdk/tests/utils/document-facts'
import { ORPCError } from '@orpc/server'
import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const assignMock = vi.fn()
Object.defineProperty(window.location, 'assign', { configurable: true, writable: true, value: assignMock })

function renderLogout(csrfToken: string | undefined) {
  setCsrfToken('')
  const facts: DocumentFacts = documentFactsFor({ csrfToken })
  return renderHook(() => useLogout(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <DocumentFactsProvider value={facts}>{children}</DocumentFactsProvider>
    ),
  })
}

afterEach(() => {
  assignMock.mockReset()
  setCsrfToken('')
})

describe('document/useLogout', () => {
  it('reads the CSRF token from document facts without callers setting a global token', async () => {
    const { orpc } = await import('@kobato/sdk/browser/client')
    expect(orpc).toBeDefined()
    const stub = installStubKobatoFetch({ 'account.auth.logout': () => ({ type: 'redirect', to: '/admin' }) })
    try {
      const { result } = renderLogout('root-csrf-token')
      await result.current('https://evil.example/phish')

      expect(stub.calls.filter((call) => call.path === 'account.auth.logout').map((call) => call.input)).toEqual([
        { redirectTo: 'https://evil.example/phish' },
      ])
      expect(stub.requests).toHaveLength(1)
      expect(stub.requests[0]?.csrfToken).toBe('root-csrf-token')
      expect(assignMock).toHaveBeenCalledWith('/admin')
    } finally {
      stub.restore()
    }
  })

  it('still calls the procedure when the document carries no token yet', async () => {
    const stub = installStubKobatoFetch({ 'account.auth.logout': () => ({ type: 'redirect', to: '/' }) })
    try {
      const { result } = renderLogout(undefined)
      await result.current('/posts/hello')

      expect(stub.requests[0]?.csrfToken).toBeNull()
      expect(assignMock).toHaveBeenCalledWith('/')
    } finally {
      stub.restore()
    }
  })

  it('falls back to the requested target when the answer is not a redirect', async () => {
    const stub = installStubKobatoFetch({ 'account.auth.logout': () => ({ type: 'error', message: 'nope' }) })
    try {
      const { result } = renderLogout('root-csrf-token')
      await result.current('/posts/hello')

      expect(assignMock).toHaveBeenCalledWith('/posts/hello')
    } finally {
      stub.restore()
    }
  })

  it('never rejects: a failed procedure call still navigates to the requested target', async () => {
    const stub = installStubKobatoFetch({
      'account.auth.logout': () => {
        throw new ORPCError('FORBIDDEN', {
          data: { descriptor: { messageKey: 'error.api.csrfFailed', fallbackMessage: 'CSRF check failed' } },
        })
      },
    })
    try {
      const { result } = renderLogout('root-csrf-token')
      await expect(result.current('/posts/hello')).resolves.toBeUndefined()

      expect(stub.calls).toHaveLength(1)
      expect(stub.requests[0]?.csrfToken).toBe('root-csrf-token')
      expect(assignMock).toHaveBeenCalledWith('/posts/hello')
    } finally {
      stub.restore()
    }
  })

  it('sends an updated CSRF token when the document facts provider value changes', async () => {
    const stub = installStubKobatoFetch({ 'account.auth.logout': () => ({ type: 'redirect', to: '/' }) })
    try {
      let currentToken = 'csrf-one'
      const Wrapper = ({ children }: { children: ReactNode }) => (
        <DocumentFactsProvider value={documentFactsFor({ csrfToken: currentToken })}>{children}</DocumentFactsProvider>
      )
      const { result, rerender } = renderHook(() => useLogout(), { wrapper: Wrapper })
      currentToken = 'csrf-two'
      rerender()
      await result.current('/next')

      expect(stub.requests.at(-1)?.csrfToken).toBe('csrf-two')
    } finally {
      stub.restore()
    }
  })
})
