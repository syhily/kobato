import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import {
  coerceBoolean,
  coerceBooleanDefaultFalse,
  coerceBooleanDefaultTrue,
} from '@kobato/api/floor/settings/sections/shared'
import z from 'zod'

export const mailValidationMessages = {
  hostnameInvalid: 'admin.settings.mail.error.hostnameInvalid',
} as const satisfies Record<string, UiMessageId>

const HOSTNAME_LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/i
const NUMERIC_LABEL = /^\d+$/

function isMailHostname(value: string): boolean {
  const labels = value.split('.')
  if (labels.length < 2) {
    return false
  }
  if (labels.every((label) => NUMERIC_LABEL.test(label))) {
    return false
  }
  return labels.every((label) => HOSTNAME_LABEL.test(label))
}

const mailHostname = z
  .string()
  .trim()
  .max(253)
  .default('')
  .refine((value) => value === '' || isMailHostname(value), {
    error: mailValidationMessages.hostnameInvalid,
  })

export const mailSchema = z.object({
  mail: z.object({
    enabled: coerceBoolean,
    notificationEmails: coerceBooleanDefaultTrue,
    sender: z.union([z.literal(''), z.email()]).default(''),
    transport: z.enum(['smtp', 'mailgun']).default('smtp').catch('smtp'),
    smtpHost: z.string().trim().max(253).default(''),
    smtpPort: z.coerce.number().int().min(1).max(65535).default(587),
    smtpUser: z.string().trim().max(512).default(''),
    smtpPass: z.string().trim().max(512).optional(),
    smtpSecure: coerceBooleanDefaultFalse,
    smtpRequireTls: coerceBooleanDefaultTrue,
    smtpRejectUnauthorized: coerceBooleanDefaultTrue,
    mailgunDomain: mailHostname,
    mailgunApiKey: z.string().trim().max(512).optional(),
  }),
})

export const mailDefaults = {
  mail: {
    enabled: false,
    notificationEmails: true,
    sender: 'noreply@example.com',
    transport: 'smtp',
    smtpHost: '',
    smtpPort: 587,
    smtpUser: '',
    smtpPass: '',
    smtpSecure: false,
    smtpRequireTls: true,
    smtpRejectUnauthorized: true,
    mailgunDomain: '',
    mailgunApiKey: '',
  },
} as const

export const mailLoaderShapeSchema = z.object({
  mail: z.object({
    enabled: z.boolean(),
    notificationEmails: z.boolean(),
    sender: z.string().trim(),
    transport: z.enum(['smtp', 'mailgun']),
    smtpHost: z.string().trim(),
    smtpPort: z.number(),
    smtpUser: z.string().trim(),
    smtpPassMask: z.string().trim().nullable(),
    smtpSecure: z.boolean(),
    smtpRequireTls: z.boolean(),
    smtpRejectUnauthorized: z.boolean(),
    mailgunDomain: z.string().trim(),
    mailgunApiKeyMask: z.string().trim().nullable(),
  }),
})

export type MailLoaderShape = z.output<typeof mailLoaderShapeSchema>

export const mailSection = {
  scope: 'blog.mail',
  key: 'mail',
  schema: mailSchema,
  adminSchema: mailLoaderShapeSchema,
  defaults: mailDefaults,
} as const
