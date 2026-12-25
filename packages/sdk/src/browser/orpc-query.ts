import { createBrowserClient, orpc } from '@kobato/sdk/browser/client'
import { createTanstackQueryUtils } from '@orpc/tanstack-query'

export function createOrpcQueryUtils(client: ReturnType<typeof createBrowserClient>) {
  return createTanstackQueryUtils(client)
}

export const orpcQuery = createOrpcQueryUtils(orpc)
