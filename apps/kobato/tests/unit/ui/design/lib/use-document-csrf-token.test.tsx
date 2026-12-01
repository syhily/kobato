// @vitest-environment happy-dom
import type { ReactNode } from 'react'

import { renderHook } from '@testing-library/react'
import { documentFactsFor } from '@tests/utils/document-facts'
import { describe, expect, it } from 'vitest'

import { DocumentFactsProvider } from '@/ui/design/lib/document-facts-context'
import { useDocumentCsrfToken } from '@/ui/design/lib/use-document-csrf-token'

function readToken(csrfToken: string | undefined) {
  return renderHook(() => useDocumentCsrfToken(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <DocumentFactsProvider value={documentFactsFor({ csrfToken })}>{children}</DocumentFactsProvider>
    ),
  }).result.current
}

describe('lib/useDocumentCsrfToken', () => {
  it('hands the document CSRF token to shared modules', () => {
    expect(readToken('csrf-123')).toBe('csrf-123')
  })

  it('is undefined when the document carries no token', () => {
    expect(readToken(undefined)).toBeUndefined()
  })
})
