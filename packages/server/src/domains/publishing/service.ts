import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { PostMetaRow } from '@kobato/db/sqlite/types'
import type { OgWarmTarget } from '@kobato/server/domains/publishing/types'

import { warmContentRenderCaches } from '@kobato/server/domains/publishing/render-warmup'
import { bumpCounter, clear } from '@kobato/server/infra/cache/registry'
import { getLogger } from '@kobato/server/infra/logger'
import { CallbackSlot, defineSharedInstance, sharedInstance } from '@kobato/server/infra/shared-instance'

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

const log = getLogger('posts.publish-hooks')

const POST_PUBLISH_HOOK_WARNING = {
  messageKey: 'content.warning.publishHookFailed',
  fallbackMessage: 'Post-publish processing (e.g. queueing Webmentions) failed; the post itself is unaffected.',
} as const satisfies ErrorMessageDescriptor

export type PostPublishHook = (
  db: Database,
  meta: PostMetaRow,
  body: LexicalEditorState,
  warnings: ErrorMessageDescriptor[],
  settings: BlogSettingsBundle | null,
) => Promise<void>

const postPublishHookKey = defineSharedInstance<CallbackSlot<PostPublishHook>>('domains/posts.publish-hook')
const slot = sharedInstance(postPublishHookKey, () => new CallbackSlot<PostPublishHook>())

export function wirePostPublishHook(hook: PostPublishHook): void {
  slot.set(hook)
}

export async function runPostPublishHooks(
  db: Database,
  meta: PostMetaRow,
  body: LexicalEditorState,
  warnings: ErrorMessageDescriptor[],
  settings: BlogSettingsBundle | null,
): Promise<void> {
  const hook = slot.require('post-publish hooks ran before wirePostPublishHook')
  try {
    await hook(db, meta, body, warnings, settings)
  } catch (err: unknown) {
    log.warn('post publish hook failed', { postId: meta.id, error: err })
    warnings.push(POST_PUBLISH_HOOK_WARNING)
  }
}
