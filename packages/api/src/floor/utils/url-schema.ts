import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { isHttpUrl } from '@kobato/api/floor/utils/safe-url'
import z from 'zod'

export const HTTP_URL_MESSAGE = 'common.error.httpUrlRequired' satisfies UiMessageId

const httpUrlSchema = z.url().refine(isHttpUrl, { error: HTTP_URL_MESSAGE })

export const optionalHttpUrlSchema = z.preprocess((value) => {
  if (typeof value !== 'string') {
    return value
  }
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}, httpUrlSchema.optional())

export const httpUrlOrEmptyStringSchema = z.preprocess(
  (value) => {
    if (value === null || value === undefined) {
      return ''
    }
    if (typeof value !== 'string') {
      return value
    }
    const trimmed = value.trim()
    return trimmed === '' ? '' : trimmed
  },
  z.union([z.literal(''), httpUrlSchema]),
)

export const optionalHttpUrlOrEmptyStringSchema = httpUrlOrEmptyStringSchema.optional()
