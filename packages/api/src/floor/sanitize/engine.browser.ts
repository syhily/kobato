import type { SanitizeStrategyConfig } from '@kobato/api/floor/sanitize/config'

import { createPurifySanitizer } from '@kobato/api/floor/sanitize/purify-core'
import createDOMPurify from 'dompurify'

const sanitize = createPurifySanitizer(createDOMPurify())

export function sanitizeHtmlEngine(html: string, config: SanitizeStrategyConfig): string {
  return sanitize(html, config)
}
