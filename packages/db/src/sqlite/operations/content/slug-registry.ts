import { eq } from 'drizzle-orm'

import type { Database } from '../../database'

import { sqliteOf } from '../../database'
import { slugRegistry } from '../../schema/config'

export function findSlugRegistryBySlug(db: Database, slug: string) {
  const rows = sqliteOf(db).select().from(slugRegistry).where(eq(slugRegistry.slug, slug)).limit(1).all()
  return rows[0] ?? null
}
