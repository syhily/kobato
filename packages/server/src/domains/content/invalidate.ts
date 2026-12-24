import { bumpCounter, clear } from '../../infra/cache/registry'
import { warmContentRenderCaches, type OgWarmTarget } from './render-warmup'

export type ContentInvalidationEvent =
  | { entity: 'post' }
  | { entity: 'page' }
  | { entity: 'category' }
  | { entity: 'tag' }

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
