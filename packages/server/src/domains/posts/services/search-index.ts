import type { Database } from '@kobato/db/sqlite/database'
import type { ContentRow } from '@kobato/db/sqlite/types'

import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { upsertPostSearchIndex } from '@kobato/db/sqlite/operations/content/post-search'
import { computeBodyText } from '@kobato/server/infra/lexical/lexical-projection'

export async function indexPostFromRevision(db: Database, postId: number, revision: ContentRow): Promise<boolean> {
  let plainText = revision.bodyText
  if (plainText === null) {
    const parsed = lexicalEditorStateSchema.safeParse(revision.body)
    if (!parsed.success) {
      return false
    }
    plainText = computeBodyText(parsed.data)
  }
  upsertPostSearchIndex(db, postId, plainText)
  return true
}
