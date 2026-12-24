import type { OgWarmTarget } from '@kobato/server/domains/publishing/types'

export type ContentRenderWarmup = (og: OgWarmTarget) => void

let renderWarmup: ContentRenderWarmup | null = null

export function wireContentRenderWarmup(next: ContentRenderWarmup): void {
  renderWarmup = next
}

export function warmContentRenderCaches(og: OgWarmTarget): void {
  if (renderWarmup === null) {
    throw new Error('content render warm-up ran before wireContentRenderWarmup')
  }
  renderWarmup(og)
}
