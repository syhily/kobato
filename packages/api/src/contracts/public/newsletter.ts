import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { okDto } from '@kobato/api/contracts/primitives'
import { HONEYPOT_INVALID_MESSAGE, HONEYPOT_MAX_LENGTH } from '@kobato/api/contracts/public/honeypot'
import z from 'zod'

const newsletterValidationMessages = {
  invalidId: 'newsletter.error.invalidId',
} as const satisfies Record<string, UiMessageId>

export const newsletterSubscribeSchema = z
  .object({
    email: z.email(),
    subtitle: z.string().trim().max(HONEYPOT_MAX_LENGTH).default(''),
  })
  .superRefine((value, ctx) => {
    if (value.subtitle.trim().length > 0) {
      ctx.addIssue({ code: 'custom', message: HONEYPOT_INVALID_MESSAGE, path: ['subtitle'] })
    }
  })
export type NewsletterSubscribeInput = z.input<typeof newsletterSubscribeSchema>

export const newsletterConfirmSchema = z.object({
  token: z.string().trim().min(1).max(128),
})
export type NewsletterConfirmInput = z.output<typeof newsletterConfirmSchema>

export const newsletterUnsubscribeSchema = z.object({
  id: z.string().trim().regex(/^\d+$/, { message: newsletterValidationMessages.invalidId }),
  sig: z.string().trim().min(1).max(128),
})
export type NewsletterUnsubscribeInput = z.output<typeof newsletterUnsubscribeSchema>

export const newsletterOkOutputSchema = okDto
