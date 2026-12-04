import { coerceBooleanDefaultFalse } from '@kobato/api/floor/settings/sections/shared'
import z from 'zod'

export const newsletterSchema = z.object({
  newsletter: z.object({
    enabled: coerceBooleanDefaultFalse,
    fromName: z.string().trim().max(80).default(''),
    subjectPrefix: z.string().trim().max(80).default(''),
  }),
})

export const newsletterDefaults = {
  newsletter: { enabled: false, fromName: '', subjectPrefix: '' },
} as const

export const newsletterSection = {
  scope: 'blog.newsletter',
  key: 'newsletter',
  schema: newsletterSchema,
  defaults: newsletterDefaults,
} as const
