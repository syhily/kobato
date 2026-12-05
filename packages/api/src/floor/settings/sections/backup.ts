import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { coerceBoolean, coerceBooleanDefaultTrue } from '@kobato/api/floor/settings/sections/shared'
import z from 'zod'

export const backupValidationMessages = {
  dayOfWeekRequired: 'admin.settings.backup.error.dayOfWeekRequired',
  dayOfMonthRequired: 'admin.settings.backup.error.dayOfMonthRequired',
  encryptionPasswordRequired: 'admin.settings.backup.error.encryptionPasswordRequired',
  encryptionPasswordTooShort: 'admin.settings.backup.error.encryptionPasswordTooShort',
} as const satisfies Record<string, UiMessageId>

export const backupSchema = z
  .object({
    scheduled: z.object({
      enabled: coerceBoolean,
      frequency: z.enum(['daily', 'weekly', 'monthly']).default('daily'),
      hour: z.coerce.number().int().min(0).max(23).default(3),
      minute: z.union([z.literal(0), z.literal(30)]).default(0),
      dayOfWeek: z.coerce.number().int().min(1).max(7).optional(),
      dayOfMonth: z.coerce.number().int().min(1).max(28).optional(),
    }),
    retention: z.object({
      enabled: coerceBooleanDefaultTrue,
      days: z.coerce.number().int().min(1).max(365).default(30),
    }),
    encryption: z
      .object({
        enabled: coerceBoolean,
        // oxlint-disable-next-line zod/prefer-string-schema-with-trim -- a passphrase keeps its exact bytes
        password: z.string().max(512).optional(),
      })
      .default({ enabled: false, password: '' }),
  })
  .superRefine((value, ctx) => {
    if (!value.scheduled.enabled) {
      return
    }
    if (value.scheduled.frequency === 'weekly' && value.scheduled.dayOfWeek === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['scheduled', 'dayOfWeek'],
        message: backupValidationMessages.dayOfWeekRequired,
      })
    }
    if (value.scheduled.frequency === 'monthly' && value.scheduled.dayOfMonth === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['scheduled', 'dayOfMonth'],
        message: backupValidationMessages.dayOfMonthRequired,
      })
    }
  })
  .superRefine((value, ctx) => {
    if (!value.encryption.enabled) {
      return
    }
    const password = value.encryption.password
    if (password === undefined || password.trim() === '') {
      ctx.addIssue({
        code: 'custom',
        path: ['encryption', 'password'],
        message: backupValidationMessages.encryptionPasswordRequired,
      })
      return
    }
    if (password.length > 0 && password.length < 8) {
      ctx.addIssue({
        code: 'custom',
        path: ['encryption', 'password'],
        message: backupValidationMessages.encryptionPasswordTooShort,
        params: { min: 8 },
      })
    }
  })

export const backupDefaults = {
  scheduled: { enabled: false, frequency: 'daily' as const, hour: 3, minute: 0 },
  retention: { enabled: true, days: 30 },
  encryption: { enabled: false, password: '' },
} as const

export const backupLoaderShapeSchema = z.object({
  scheduled: z.object({
    enabled: z.boolean(),
    frequency: z.enum(['daily', 'weekly', 'monthly']),
    hour: z.number(),
    minute: z.union([z.literal(0), z.literal(30)]),
    dayOfWeek: z.number().optional(),
    dayOfMonth: z.number().optional(),
  }),
  retention: z.object({ enabled: z.boolean(), days: z.number() }),
  // oxlint-disable-next-line zod/prefer-string-schema-with-trim -- a stored passphrase keeps its exact bytes
  encryption: z.object({ enabled: z.boolean(), password: z.string().optional() }),
  passwordMask: z.string().trim().nullable(),
})

export type BackupLoaderShape = z.output<typeof backupLoaderShapeSchema>

export const backupSection = {
  scope: 'blog.backup',
  key: 'backup',
  schema: backupSchema,
  adminSchema: backupLoaderShapeSchema,
  defaults: backupDefaults,
} as const
