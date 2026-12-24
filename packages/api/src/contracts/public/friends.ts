import { okDto } from '@kobato/api/contracts/primitives'
import { HONEYPOT_INVALID_MESSAGE, HONEYPOT_MAX_LENGTH } from '@kobato/api/contracts/public/honeypot'
import { isHttpUrl } from '@kobato/api/floor/utils/safe-url'
import { HTTP_URL_MESSAGE } from '@kobato/api/floor/utils/url-schema'
import z from 'zod'

const optionalDescription = z
  .string()
  .trim()
  .max(999)
  .nullish()
  .transform((value) => (value === null || value === undefined || value === '' ? undefined : value))

const optionalHttpUrl = z
  .union([z.url().max(500).refine(isHttpUrl, { error: HTTP_URL_MESSAGE }), z.literal('')])
  .optional()
  .transform((value) => (value === undefined || value === '' ? undefined : value))

export const applyFriendSchema = z
  .object({
    website: z.string().trim().min(1).max(80),
    homepage: z.url().max(500).refine(isHttpUrl, { error: HTTP_URL_MESSAGE }),
    description: optionalDescription,
    poster: optionalHttpUrl,
    rssUrl: optionalHttpUrl,
    contact: z.string().trim().max(HONEYPOT_MAX_LENGTH).default(''),
  })
  .superRefine((value, ctx) => {
    if (value.contact.trim().length > 0) {
      ctx.addIssue({ code: 'custom', message: HONEYPOT_INVALID_MESSAGE, path: ['contact'] })
    }
  })
export type ApplyFriendInput = z.input<typeof applyFriendSchema>

export const friendsApplyOutputSchema = okDto
