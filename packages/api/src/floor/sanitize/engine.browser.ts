import createDOMPurify from 'dompurify'

import type { SanitizeStrategyConfig } from './config'

import { createPurifySanitizer } from './purify-core'

const sanitize = createPurifySanitizer(createDOMPurify())

export function sanitizeHtmlEngine(html: string, config: SanitizeStrategyConfig): string {
  return sanitize(html, config)
}
