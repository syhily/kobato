import { rumClientIdentitySchema } from '@kobato/api/floor/settings/sections/observability'
import z from 'zod'

export const frontendRumBootstrapSchema = z.strictObject({
  applicationId: z.string().trim().min(1),
  service: z.string().trim().min(1),
  environment: z.enum(['development', 'production']),
  sessionSampleRate: z.number().min(0).max(100),
  clientIdentity: rumClientIdentitySchema,
})

export type FrontendRumBootstrap = z.output<typeof frontendRumBootstrapSchema>

export const RUM_RELAY_CLIENT_TOKEN = 'kobato-relay'
