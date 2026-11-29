import { rumClientIdentitySchema } from '@kobato/api/floor/settings/sections/observability'
import { z } from 'zod'

export const frontendRumBootstrapSchema = z
  .object({
    applicationId: z.string().min(1),
    service: z.string().min(1),
    environment: z.enum(['development', 'production']),
    sessionSampleRate: z.number().min(0).max(100),
    clientIdentity: rumClientIdentitySchema,
  })
  .strict()

export type FrontendRumBootstrap = z.infer<typeof frontendRumBootstrapSchema>

export const RUM_RELAY_CLIENT_TOKEN = 'kobato-relay'
