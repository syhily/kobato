import type { OgWarmTarget } from '@kobato/server/domains/publishing/types'

import { warmContentRenderCaches } from '@kobato/server/domains/publishing/render-warmup'
import { bumpCounter, clear } from '@kobato/server/infra/cache/registry'

type ContentInvalidationEvent = { entity: 'post' } | { entity: 'page' } | { entity: 'category' } | { entity: 'tag' }

export function invalidateContent(event: ContentInvalidationEvent, og?: OgWarmTarget | null): void {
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
  warmContentRenderCaches(og)
}
