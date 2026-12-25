import type { Database } from '@kobato/db/sqlite/database'
import type { Logger } from '@kobato/server/infra/logger'

import { listCommentBodyPage, updateCommentBodyIfUnchanged } from '@kobato/db/sqlite/operations/engagement/comment'
import { isLegacyCommentState, toCommentMarkdown } from '@kobato/server/domains/engagement/comments/comment-body'
import { isVitest } from '@kobato/server/infra/config'

const BACKFILL_PAGE_SIZE = 200

export async function backfillCommentMarkdown(
  db: Database,
  log: Logger,
  convert: (body: string) => string = toCommentMarkdown,
): Promise<void> {
  if (isVitest() && convert === toCommentMarkdown) {
    return
  }

  try {
    let converted = 0
    let afterId = 0
    for (;;) {
      const page = await listCommentBodyPage(db, afterId, BACKFILL_PAGE_SIZE)
      if (page.length === 0) {
        break
      }
      for (const row of page) {
        if (!isLegacyCommentState(row.body)) {
          continue
        }
        const markdown = convert(row.body)
        const changed = await updateCommentBodyIfUnchanged(db, row.id, row.body, markdown)
        if (changed > 0) {
          converted += 1
        }
      }
      afterId = page[page.length - 1].id
      if (page.length < BACKFILL_PAGE_SIZE) {
        break
      }
    }
    log.info('Comment body markdown backfill finished', { converted })
  } catch (error) {
    log.error('Comment body markdown backfill failed', { error })
  }
}
