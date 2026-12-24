import type { DbExecutor } from '@kobato/db/sqlite/database'

import { postTag } from '@kobato/db/sqlite/schema/post-tag'
import { tag as tagTable } from '@kobato/db/sqlite/schema/taxonomy'
import { eq, inArray } from 'drizzle-orm'

export function replacePostTagLinks(db: DbExecutor, postId: number, tagNames: readonly string[]): void {
  const tagIds =
    tagNames.length > 0
      ? db
          .select({ id: tagTable.id })
          .from(tagTable)
          .where(inArray(tagTable.name, tagNames))
          .all()
          .map((row) => row.id)
      : []
  db.delete(postTag).where(eq(postTag.postId, postId)).run()
  if (tagIds.length > 0) {
    db.insert(postTag)
      .values(tagIds.map((tagId) => ({ postId, tagId })))
      .onConflictDoNothing()
      .run()
  }
}
