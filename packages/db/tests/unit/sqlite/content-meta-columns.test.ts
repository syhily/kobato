import type { ContentMetaFieldKey } from '@kobato/api/contracts/admin/content-admin-base'
import type { PageMetaRow, PostMetaRow } from '@kobato/db/sqlite/types'

import { upsertMetaBaseSchema } from '@kobato/api/contracts/admin/content-admin-base'
import { page } from '@kobato/db/sqlite/schema/page'
import { post } from '@kobato/db/sqlite/schema/post'
import { getTableColumns } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

const postCarriesContentMeta: PostMetaRow extends Record<ContentMetaFieldKey, unknown> ? true : never = true
const pageCarriesContentMeta: PageMetaRow extends Record<ContentMetaFieldKey, unknown> ? true : never = true

describe('sqlite schema — shared content metadata columns', () => {
  it('gives every shared metadata field a column on both meta tables', () => {
    const fieldKeys = Object.keys(upsertMetaBaseSchema.shape).filter((key) => key !== 'id')
    const postColumns = Object.keys(getTableColumns(post))
    const pageColumns = Object.keys(getTableColumns(page))
    for (const key of fieldKeys) {
      expect(postColumns).toContain(key)
      expect(pageColumns).toContain(key)
    }
    expect(postCarriesContentMeta).toBe(true)
    expect(pageCarriesContentMeta).toBe(true)
  })
})
