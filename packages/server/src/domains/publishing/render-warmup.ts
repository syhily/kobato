import type { OgWarmTarget } from '@kobato/server/domains/publishing/types'

import { CallbackSlot, defineSharedInstance, sharedInstance } from '@kobato/server/infra/shared-instance'

export type ContentRenderWarmup = (og: OgWarmTarget) => void

const renderWarmupKey = defineSharedInstance<CallbackSlot<ContentRenderWarmup>>('domains/content.render-warmup')
const slot = sharedInstance(renderWarmupKey, () => new CallbackSlot<ContentRenderWarmup>())

export function wireContentRenderWarmup(next: ContentRenderWarmup): void {
  slot.set(next)
}

export function warmContentRenderCaches(og: OgWarmTarget): void {
  slot.require('content render warm-up ran before wireContentRenderWarmup')(og)
}
