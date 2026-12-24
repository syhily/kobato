import { describe, expect, it } from 'vitest'

import type { Assert, Equals } from '../../../../src/floor/utils/type-equals'

import {
  adminMetaBaseDto,
  upsertMetaBaseSchema,
  type ContentMetaFieldKey,
  type UpsertMetaBaseInput,
  type UpsertMetaBaseSchemaInput,
} from '../../../../src/contracts/admin/content-admin-base'
import { adminPageDto, upsertPageMetaSchema } from '../../../../src/contracts/admin/pages'
import { adminPostDto, upsertPostMetaSchema } from '../../../../src/contracts/admin/posts'
import { unsafeCast } from '../../../../src/floor/utils/unsafe-cast'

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

  it('parses the safe booleans to plain booleans and settles every transformed text value', () => {
    const parsedBooleansArePlainBooleans: Assert<Equals<UpsertMetaBaseInput['published'], boolean | undefined>> = true
    const preParseBooleansCarryTheWireLiterals: Assert<
      Equals<UpsertMetaBaseSchemaInput['published'], 'true' | 'false' | boolean | undefined>
    > = true
    const parsedTransformedTextSettles: Assert<
      Equals<
        [UpsertMetaBaseInput['summary'], UpsertMetaBaseInput['cover'], UpsertMetaBaseInput['og']],
        [string, string, string | null]
      >
    > = true
    expect(parsedBooleansArePlainBooleans).toBe(true)
    expect(preParseBooleansCarryTheWireLiterals).toBe(true)
    expect(parsedTransformedTextSettles).toBe(true)
  })
})
