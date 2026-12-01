import { strategyToConfig, type SafeHtmlStrategy } from '@kobato/api/floor/sanitize/config'
import { sanitizeHtmlEngine } from '@kobato/api/floor/sanitize/engine.node'

export function sanitizeHtmlString(html: string, strategy: SafeHtmlStrategy): string {
  return sanitizeHtmlEngine(html, strategyToConfig(strategy))
}

export { sanitizeHtmlString as sanitizeHtml }
