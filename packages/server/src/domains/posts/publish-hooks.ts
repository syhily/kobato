import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'
import type { Database } from '@kobato/db/sqlite/database'
import type { PostMetaRow } from '@kobato/db/sqlite/types'

import { getLogger } from '@kobato/server/infra/logger'
import { CallbackSlot, defineSharedInstance, sharedInstance } from '@kobato/server/infra/shared-instance'

const log = getLogger('posts.publish-hooks')

export const POST_PUBLISH_HOOK_WARNING = {
  messageKey: 'content.warning.publishHookFailed',
  fallbackMessage: 'Post-publish processing (e.g. queueing Webmentions) failed; the post itself is unaffected.',
} as const satisfies ErrorMessageDescriptor

export type PostPublishHook = (
  db: Database,
  meta: PostMetaRow,
  body: LexicalEditorState,
  warnings: ErrorMessageDescriptor[],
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
): Promise<void> {
  const hook = slot.require('post-publish hooks ran before wirePostPublishHook')
  try {
    await hook(db, meta, body, warnings)
  } catch (err: unknown) {
    log.warn('post publish hook failed', { postId: meta.id, error: err })
    warnings.push(POST_PUBLISH_HOOK_WARNING)
  }
}
