import { contentMetaColumns } from '@kobato/db/sqlite/schema/content-meta-columns'
import { category } from '@kobato/db/sqlite/schema/taxonomy'
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

export const post = sqliteTable(
  'post',
  {
    ...contentMetaColumns(),
    visible: integer('visible', { mode: 'boolean' }).notNull().default(true),
    categoryId: integer('category_id').references(() => category.id, { onDelete: 'set null' }),
    alias: text('alias', { mode: 'json' })
      .$type<string[]>()
      .notNull()
      .$defaultFn(() => []),
    pinnedAt: integer('pinned_at', { mode: 'timestamp_ms' }),
  },
  (table) => [
    index('idx_post_deleted_at').on(table.deletedAt),
    index('idx_post_category_id').on(table.categoryId),
    index('idx_post_published_at').on(table.publishedAt),
    index('idx_post_first_published_at').on(table.firstPublishedAt),
    index('idx_post_pinned_at').on(table.pinnedAt),
    index('idx_post_catalog').on(table.deletedAt, table.published, table.firstPublishedAt),
    index('idx_post_live_gate').on(
      table.deletedAt,
      table.published,
      table.visible,
      table.publishedAt,
      table.publishedRevisionId,
    ),
    index('idx_post_author_id').on(table.authorId),
  ],
)
