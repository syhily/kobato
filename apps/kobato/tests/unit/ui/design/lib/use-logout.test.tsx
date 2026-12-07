// @vitest-environment happy-dom

import type { DocumentFacts } from '@kobato/sdk/document/document-facts-context'
import type { ReactNode } from 'react'

import { DocumentFactsProvider } from '@kobato/sdk/document/document-facts-context'
import { ORPCError } from '@orpc/server'
import { renderHook } from '@testing-library/react'
import { TEST_DOCUMENT_FACTS } from '@tests/utils/document-facts'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useLogout } from '@/ui/design/lib/use-logout'

const assignMock = vi.fn()
Object.defineProperty(window.location, 'assign', { configurable: true, writable: true, value: assignMock })

function renderLogout(csrfToken: string | undefined) {
  const facts: DocumentFacts = { ...TEST_DOCUMENT_FACTS, csrfToken }
  return renderHook(() => useLogout(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <DocumentFactsProvider value={facts}>{children}</DocumentFactsProvider>
    ),
  })
}

afterEach(() => {
  assignMock.mockReset()
})

describe('ui/shared/auth/useLogout', () => {
  it('calls account.auth.logout and navigates to the server-sanitized target', async () => {
    const stub = installStubKobato({ 'account.auth.logout': () => ({ type: 'redirect', to: '/admin' }) })

    const { result } = renderLogout('root-csrf-token')
    await result.current('https://evil.example/phish')

    expect(stub.callsFor('account.auth.logout')).toEqual([{ redirectTo: 'https://evil.example/phish' }])
    expect(stub.requests).toHaveLength(1)
    expect(stub.requests[0]?.csrfToken).toBe('root-csrf-token')
    expect(assignMock).toHaveBeenCalledWith('/admin')
  })

  it('still calls the procedure when the document carries no token yet', async () => {
    const stub = installStubKobato({ 'account.auth.logout': () => ({ type: 'redirect', to: '/' }) })

    const { result } = renderLogout(undefined)
    await result.current('/posts/hello')

    expect(stub.callsFor('account.auth.logout')).toEqual([{ redirectTo: '/posts/hello' }])
    expect(stub.requests[0]?.csrfToken).toBeNull()
    expect(assignMock).toHaveBeenCalledWith('/')
  })

  it('falls back to the requested target when the answer is not a redirect', async () => {
    installStubKobato({ 'account.auth.logout': () => ({ type: 'error', message: 'nope' }) })

    const { result } = renderLogout('root-csrf-token')
    await result.current('/posts/hello')

    expect(assignMock).toHaveBeenCalledWith('/posts/hello')
  })

  it('never rejects: a failed procedure call still navigates to the requested target', async () => {
    const stub = installStubKobato({
      'account.auth.logout': () => {
        throw new ORPCError('FORBIDDEN', {
          data: { descriptor: { messageKey: 'error.api.csrfFailed', fallbackMessage: 'CSRF check failed' } },
        })
      },
    })

    const { result } = renderLogout('root-csrf-token')
    await expect(result.current('/posts/hello')).resolves.toBeUndefined()

    expect(stub.callsFor('account.auth.logout')).toHaveLength(1)
    expect(stub.requests[0]?.csrfToken).toBe('root-csrf-token')
    expect(assignMock).toHaveBeenCalledWith('/posts/hello')
  })
})
