import type { SanitizeStrategyConfig } from '@kobato/api/floor/sanitize/config'
import type { WindowLike } from 'dompurify'

import { createPurifySanitizer } from '@kobato/api/floor/sanitize/purify-core'
import createDOMPurify from 'dompurify'
import { JSDOM } from 'jsdom'

let cachedSanitizer: ReturnType<typeof createPurifySanitizer> | undefined

function isWindowLike(value: unknown): value is WindowLike {
  return typeof value === 'object' && value !== null && 'DOMParser' in value && typeof value.DOMParser === 'function'
}

function getSanitizer(): ReturnType<typeof createPurifySanitizer> {
  if (!cachedSanitizer) {
    const dom = new JSDOM('')
    if (!isWindowLike(dom.window)) {
      throw new Error('JSDOM window does not satisfy DOMPurify WindowLike')
    }
    cachedSanitizer = createPurifySanitizer(createDOMPurify(dom.window))
  }
  return cachedSanitizer
}

export function sanitizeHtmlEngine(html: string, config: SanitizeStrategyConfig): string {
  return getSanitizer()(html, config)
}
