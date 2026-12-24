import { orpc } from '@kobato/sdk/browser/client'
import { useCallback } from 'react'

export function useLogout(): (redirectTo: string) => Promise<void> {
  return useCallback(async (redirectTo: string) => {
    try {
      const result = await orpc.account.auth.logout({ redirectTo })
      window.location.assign(result.type === 'redirect' ? result.to : redirectTo)
    } catch {
      window.location.assign(redirectTo)
    }
  }, [])
}
