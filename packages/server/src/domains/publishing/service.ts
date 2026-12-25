import type { OgWarmTarget } from '@kobato/server/infra/runtime'

import { getActiveRuntime } from '@kobato/server/infra/active-runtime'
import { bumpCounter, clear } from '@kobato/server/infra/cache/registry'

type ContentInvalidationEvent = { entity: 'post' } | { entity: 'page' } | { entity: 'category' } | { entity: 'tag' }

export type ContentWarmupFn = (og: OgWarmTarget) => void

export function invalidateContent(
  event: ContentInvalidationEvent,
  og?: OgWarmTarget | null,
  warmup?: ContentWarmupFn,
): void {
  switch (event.entity) {
    case 'post':
      clear('feed')
      clear('sitemap')
      bumpCounter('searchResult')
      break
    case 'page':
      clear('sitemap')
      break
    case 'category':
      clear('feed')
      break
    case 'tag':
      clear('feed')
  }
  if (og === undefined || og === null) {
    return
  }
  ;(warmup ?? getActiveRuntime()?.integrations.warmContent)?.(og)
}
