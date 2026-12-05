import {
  adminMetaBaseDto,
  upsertMetaBaseSchema,
  type ContentMetaFieldKey,
} from '@kobato/api/contracts/admin/content-admin-base'
import { adminPageDto, upsertPageMetaSchema } from '@kobato/api/contracts/admin/pages'
import { adminPostDto, upsertPostMetaSchema } from '@kobato/api/contracts/admin/posts'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { describe, expect, it } from 'vitest'

const CONTENT_META_FIELD_KEYS = [
  'slug',
  'title',
  'summary',
  'cover',
  'og',
  'published',
  'commentsEnabled',
  'webmentionsEnabled',
  'showToc',
  'showUpdated',
  'contentLanguage',
  'publishedAt',
] as const satisfies readonly ContentMetaFieldKey[]

function typedKeys<T extends object>(shape: T): readonly (keyof T & string)[] {
  return unsafeCast<readonly (keyof T & string)[]>(Object.keys(shape))
}

describe('contracts/admin/content-admin-base — the shared content metadata declaration', () => {
  it('declares exactly the upsert base schema’s fields, id excluded', () => {
    const wireFields = Object.keys(upsertMetaBaseSchema.shape)
      .filter((key) => key !== 'id')
      .sort()
    expect([...CONTENT_META_FIELD_KEYS].sort()).toEqual(wireFields)
  })

  it('carries every shared metadata field on the admin meta dto', () => {
    const dtoFields = Object.keys(adminMetaBaseDto.shape)
    for (const key of CONTENT_META_FIELD_KEYS) {
      expect(dtoFields).toContain(key)
    }
  })

  it('composes the post and page wire schemas from the same base rows', () => {
    for (const key of typedKeys(upsertMetaBaseSchema.shape)) {
      expect(upsertPostMetaSchema.shape[key]).toBe(upsertMetaBaseSchema.shape[key])
      expect(upsertPageMetaSchema.shape[key]).toBe(upsertMetaBaseSchema.shape[key])
    }
    for (const key of typedKeys(adminMetaBaseDto.shape)) {
      expect(adminPostDto.shape[key]).toBe(adminMetaBaseDto.shape[key])
      expect(adminPageDto.shape[key]).toBe(adminMetaBaseDto.shape[key])
    }
  })
})
