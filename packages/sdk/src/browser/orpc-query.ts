import { orpc } from '@kobato/sdk/browser/client'
import { createORPCReactQueryUtils } from '@orpc/react-query'

export const orpcQuery = createORPCReactQueryUtils(orpc)
