import { orpc } from '@kobato/sdk/browser/client'
import { createTanstackQueryUtils } from '@orpc/tanstack-query'

export const orpcQuery = createTanstackQueryUtils(orpc)
