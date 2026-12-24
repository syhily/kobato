import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { coerceBooleanDefaultFalse } from '@kobato/api/floor/settings/sections/shared'
import z from 'zod'

export const rumClientIdentitySchema = z.enum(['anonymous', 'forward'])

export type RumClientIdentity = z.output<typeof rumClientIdentitySchema>

export const observabilityValidationMessages = {
  endpointInvalid: 'admin.settings.observability.error.endpointInvalid',
  endpointHttps: 'admin.settings.observability.error.endpointHttps',
  organizationInvalid: 'admin.settings.observability.error.organizationInvalid',
} as const satisfies Record<string, UiMessageId>

const logsReadSchema = z.object({ enabled: coerceBooleanDefaultFalse }).default({ enabled: false })
const frontendReadSchema = z
  .object({
    enabled: coerceBooleanDefaultFalse,
    sessionSampleRate: z.coerce.number().min(0).max(100).default(100),
    clientIdentity: rumClientIdentitySchema.catch('anonymous').default('anonymous'),
  })
  .default({ enabled: false, sessionSampleRate: 100, clientIdentity: 'anonymous' })

const logsWriteSchema = z
  .strictObject({ enabled: coerceBooleanDefaultFalse })

  .default({ enabled: false })
const frontendWriteSchema = z
  .strictObject({
    enabled: coerceBooleanDefaultFalse,
    sessionSampleRate: z.coerce.number().min(0).max(100).default(100),
    clientIdentity: rumClientIdentitySchema.default('anonymous'),
  })

  .default({ enabled: false, sessionSampleRate: 100, clientIdentity: 'anonymous' })

const observabilityShape = {
  enabled: coerceBooleanDefaultFalse,
  endpoint: z.string().trim().max(500).default(''),
  organization: z.string().trim().max(64).default(''),
  username: z.string().trim().max(320).default(''),
  // oxlint-disable-next-line zod/prefer-string-schema-with-trim -- a password keeps the exact bytes its owner typed
  password: z.string().max(512).optional(),
  sampleRate: z.coerce.number().min(0).max(1).default(1),
  includeRedactedSql: coerceBooleanDefaultFalse,
  retentionDays: z.coerce.number().int().min(0).max(3650).default(0),
  logs: logsReadSchema,
  frontend: frontendReadSchema,
  rumClientToken: z.string().trim().max(4096).optional(),
  verifiedFingerprint: z.string().trim().max(128).default(''),
  provisionedFingerprint: z.string().trim().max(128).default(''),
}

export const observabilitySchema = z.object({ observability: z.object(observabilityShape) })

export const observabilityWriteSchema = z.strictObject({
  observability: z.strictObject({ ...observabilityShape, logs: logsWriteSchema, frontend: frontendWriteSchema }),
})

export const observabilityDefaults = {
  observability: {
    enabled: false,
    endpoint: '',
    organization: '',
    username: '',
    password: '',
    sampleRate: 1,
    includeRedactedSql: false,
    retentionDays: 0,
    logs: { enabled: false },
    frontend: { enabled: false, sessionSampleRate: 100, clientIdentity: 'anonymous' },
    rumClientToken: '',
    verifiedFingerprint: '',
    provisionedFingerprint: '',
  },
} as const

export const observabilitySection = {
  scope: 'blog.observability',
  key: 'observability',
  schema: observabilitySchema,
  writeSchema: observabilityWriteSchema,
  defaults: observabilityDefaults,
} as const
