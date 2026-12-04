import { isHttpUrl } from '@kobato/api/floor/utils/safe-url'
import z from 'zod'

const MAX_URL_LENGTH = 2048

export const webmentionReceiveSchema = z.object({
  source: z
    .string()
    .trim()
    .min(1, { message: 'source is required' })
    .max(MAX_URL_LENGTH)
    .refine(isHttpUrl, { error: 'source must be a valid http(s) URL' }),
  target: z
    .string()
    .trim()
    .min(1, { message: 'target is required' })
    .max(MAX_URL_LENGTH)
    .refine(isHttpUrl, { error: 'target must be a valid http(s) URL' }),
})
export type WebmentionReceiveInput = z.output<typeof webmentionReceiveSchema>
