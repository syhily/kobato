import { strategyToConfig, type SafeHtmlStrategy } from './config'
import { sanitizeHtmlEngine } from './engine.node'

export function sanitizeHtmlString(html: string, strategy: SafeHtmlStrategy): string {
  return sanitizeHtmlEngine(html, strategyToConfig(strategy))
}
