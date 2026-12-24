import z from 'zod'

import { coerceBoolean, coerceBooleanDefaultTrue } from './shared'

export const analyticsSchema = z.object({
  analytics: z.object({
    trackAdmin: coerceBoolean,
    keepBotRows: coerceBoolean,
    geoipAutoUpdate: coerceBooleanDefaultTrue,
  }),
})

export const analyticsDefaults = {
  analytics: { trackAdmin: false, keepBotRows: false, geoipAutoUpdate: true },
} as const

export const analyticsSection = {
  scope: 'blog.analytics',
  key: 'analytics',
  schema: analyticsSchema,
  defaults: analyticsDefaults,
} as const
