import '@kobato/db/sqlite/database'
import '@kobato/db/sqlite/operations/taxonomy/tag'

export interface CountPostsByTaxonomyOptions {
  kind: 'category' | 'tag'
  gate: 'admin' | 'public'
  name?: string
  names?: readonly string[]
}
