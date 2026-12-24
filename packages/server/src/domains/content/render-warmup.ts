import { CallbackSlot, sharedInstance } from '@kobato/server/infra/shared-instance'

export interface OgWarmTarget {
  slug: string
  title: string
  summary: string
  cover: string
}

export type ContentRenderWarmup = (og: OgWarmTarget) => void

const slot = sharedInstance('domains/content.render-warmup', () => new CallbackSlot<ContentRenderWarmup>())

export function wireContentRenderWarmup(next: ContentRenderWarmup): void {
  slot.set(next)
}

export function warmContentRenderCaches(og: OgWarmTarget): void {
  slot.require('content render warm-up ran before wireContentRenderWarmup')(og)
}
