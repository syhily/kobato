import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { randomUUID } from 'node:crypto'

export const metric = sqliteTable(
  'metric',
  {
    id: integer('id').primaryKey({ autoIncrement: true }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
    type: text('type', { enum: ['post', 'page'] })
      .$type<'post' | 'page'>()
      .notNull(),
    ownerId: integer('owner_id').notNull(),
    publicId: text('public_id')
      .notNull()
      .$defaultFn(() => randomUUID()),
    voteUp: integer('vote_up'),
    voteDown: integer('vote_down'),
    pv: integer('pv'),
  },
  (table) => [
    uniqueIndex('uq_metric_public_id').on(table.publicId),
    uniqueIndex('uq_metric_owner').on(table.type, table.ownerId),
    index('idx_metric_deleted_at').on(table.deletedAt),
  ],
)

export const like = sqliteTable(
  'like',
  {
    id: integer('id').primaryKey({ autoIncrement: true }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
    token: text('token'),
    type: text('type', { enum: ['post', 'page'] })
      .$type<'post' | 'page'>()
      .notNull(),
    ownerId: integer('owner_id').notNull(),
  },
  (table) => [index('idx_like_token').on(table.token), index('idx_like_owner').on(table.type, table.ownerId)],
)
