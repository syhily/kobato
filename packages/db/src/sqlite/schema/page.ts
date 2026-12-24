import { contentMetaColumns } from '@kobato/db/sqlite/schema/content-meta-columns'
import { index, integer, sqliteTable } from 'drizzle-orm/sqlite-core'

export const page = sqliteTable(
  'page',
  {
    ...contentMetaColumns(),
    showFriends: integer('show_friends', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [
    index('idx_page_deleted_at').on(table.deletedAt),
    index('idx_page_first_published_at').on(table.firstPublishedAt),
    index('idx_page_catalog').on(table.deletedAt, table.published, table.firstPublishedAt),
    index('idx_page_author_id').on(table.authorId),
  ],
)
