import { orpc, setCsrfToken } from '@kobato/sdk/browser/client'
import { useCallback } from 'react'

import { useDocumentCsrfToken } from '@/ui/design/lib/use-document-csrf-token'

export function useLogout(): (redirectTo: string) => Promise<void> {
  const csrfToken = useDocumentCsrfToken()
  return useCallback(
    async (redirectTo: string) => {
      if (csrfToken) {
        setCsrfToken(csrfToken)
      }
      try {
        const result = await orpc.account.auth.logout({ redirectTo })
        window.location.assign(result.type === 'redirect' ? result.to : redirectTo)
      } catch {
        window.location.assign(redirectTo)
      }
    },
    [csrfToken],
  )
}
