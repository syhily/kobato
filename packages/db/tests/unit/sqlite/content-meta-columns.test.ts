import type { ContentMetaFieldKey } from '@kobato/api/contracts/admin/content-admin-base'
import type { Column } from 'drizzle-orm'

import { upsertMetaBaseSchema } from '@kobato/api/contracts/admin/content-admin-base'
import { getTableColumns } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { PageMetaRow, PostMetaRow } from '../../../src/sqlite/types'

import { page } from '../../../src/sqlite/schema/page'
import { post } from '../../../src/sqlite/schema/post'

const postCarriesContentMeta: PostMetaRow extends Record<ContentMetaFieldKey, unknown> ? true : never = true
const pageCarriesContentMeta: PageMetaRow extends Record<ContentMetaFieldKey, unknown> ? true : never = true
const contentMetaFieldKeys = Object.keys(upsertMetaBaseSchema.shape).filter((key) => key !== 'id')

describe('sqlite schema — shared content metadata columns', () => {
  it('gives every shared metadata field a column on both meta tables', () => {
    const postColumns = Object.keys(getTableColumns(post))
    const pageColumns = Object.keys(getTableColumns(page))
    for (const key of contentMetaFieldKeys) {
      expect(postColumns).toContain(key)
      expect(pageColumns).toContain(key)
    }
    expect(postCarriesContentMeta).toBe(true)
    expect(pageCarriesContentMeta).toBe(true)
  })

  it('declares matching SQL column names and data types on both tables for every shared field key', () => {
    const postColumns: Record<string, Column> = getTableColumns(post)
    const pageColumns: Record<string, Column> = getTableColumns(page)
    for (const key of contentMetaFieldKeys) {
      expect(postColumns[key]).toBeDefined()
      expect(pageColumns[key]).toBeDefined()
      expect(postColumns[key]?.name).toBe(pageColumns[key]?.name)
      expect(postColumns[key]?.dataType).toBe(pageColumns[key]?.dataType)
    }
  })
})
