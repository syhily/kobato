import type { UpsertMetaBaseInput } from '@kobato/api/contracts/admin/content-admin-base'
import type { Assert, Equals } from '@kobato/api/floor/utils/type-equals'

import { upsertMetaBaseSchema } from '@kobato/api/contracts/admin/content-admin-base'
import { describe, expect, it } from 'vitest'

import {
  contentMetaDtoFields,
  metaDateFromWire,
  metaWriteInputFromWire,
  type ContentMetaIdentityFields,
  type ContentMetaRowFields,
  type ContentMetaWriteFields,
} from '../../../../../src/domains/content/schemas/meta-fields'

const IDENTITY_FIELDS: readonly (keyof ContentMetaIdentityFields)[] = [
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
]

const WIRE_META_FIELDS = Object.keys(upsertMetaBaseSchema.shape).filter((key) => key !== 'id')

const rowFields: ContentMetaRowFields = {
  slug: 'hello-world',
  title: 'Hello World',
  summary: 'The summary',
  cover: '/images/cover.png',
  og: '/images/og.png',
  published: true,
  commentsEnabled: true,
  webmentionsEnabled: false,
  showToc: true,
  showUpdated: true,
  contentLanguage: 'zh-Hant-TW',
  publishedAt: new Date('2026-01-02T03:04:05.000Z'),
}

function wireInput(overrides: Partial<UpsertMetaBaseInput> = {}): UpsertMetaBaseInput {
  return {
    title: 'Hello World',
    summary: 'The summary',
    cover: '/images/cover.png',
    og: '/images/og.png',
    published: true,
    commentsEnabled: true,
    webmentionsEnabled: false,
    showToc: true,
    showUpdated: true,
    contentLanguage: 'zh-Hant-TW',
    ...overrides,
  }
}

describe('content/meta-fields — metaWriteInputFromWire', () => {
  it('passes every shared metadata field through unchanged', () => {
    const input = wireInput({ slug: 'hello-world' })
    const result = metaWriteInputFromWire(input)
    for (const key of IDENTITY_FIELDS) {
      expect(result[key]).toEqual(input[key])
    }
  })

  it('keeps the nullable wire fields nullable (og null, contentLanguage null)', () => {
    const result = metaWriteInputFromWire(wireInput({ og: null, contentLanguage: null }))
    expect(result.og).toBeNull()
    expect(result.contentLanguage).toBeNull()
  })

  it('converts the ISO wire publishedAt into a Date and keeps the unset states', () => {
    expect(metaWriteInputFromWire(wireInput({ publishedAt: '2026-01-02T03:04:05.000Z' })).publishedAt).toEqual(
      new Date('2026-01-02T03:04:05.000Z'),
    )
    expect(metaWriteInputFromWire(wireInput({ publishedAt: null })).publishedAt).toBeNull()
    expect(metaWriteInputFromWire(wireInput()).publishedAt).toBeUndefined()
  })

  it('never carries the wire id into the domain write input', () => {
    const result = metaWriteInputFromWire(wireInput({ id: '42' }))
    expect('id' in result).toBe(false)
  })

  it('carries every shared wire field structurally, straight from the schema shape', () => {
    const input = upsertMetaBaseSchema.parse({
      slug: 'hello-world',
      title: 'Hello World',
      summary: 'The summary',
      cover: '/images/cover.png',
      og: '/images/og.png',
      published: true,
      commentsEnabled: false,
      webmentionsEnabled: false,
      showToc: true,
      showUpdated: true,
      contentLanguage: 'ja',
      publishedAt: '2030-06-01T08:00:00.000Z',
    })
    const result = metaWriteInputFromWire(input)
    expect([...WIRE_META_FIELDS].sort()).toEqual([...IDENTITY_FIELDS, 'publishedAt'].sort())
    for (const key of WIRE_META_FIELDS) {
      expect(key in result).toBe(true)
    }
    expect(result.publishedAt).toEqual(new Date('2030-06-01T08:00:00.000Z'))
  })
})

describe('content/meta-fields — metaDateFromWire', () => {
  it('keeps undefined and null as-is and parses ISO strings', () => {
    expect(metaDateFromWire(undefined)).toBeUndefined()
    expect(metaDateFromWire(null)).toBeNull()
    expect(metaDateFromWire('2026-06-01T08:00:00.000Z')).toEqual(new Date('2026-06-01T08:00:00.000Z'))
  })
})

describe('content/meta-fields — ContentMetaWriteFields', () => {
  it('derives parsed output values under the wire-input optionality keys', () => {
    const booleansParseToPlainBooleans: Assert<
      Equals<
        [
          ContentMetaWriteFields['published'],
          ContentMetaWriteFields['commentsEnabled'],
          ContentMetaWriteFields['webmentionsEnabled'],
          ContentMetaWriteFields['showToc'],
          ContentMetaWriteFields['showUpdated'],
        ],
        [boolean | undefined, boolean | undefined, boolean | undefined, boolean | undefined, boolean | undefined]
      >
    > = true
    const transformedTextStaysOptionalAndPrecise: Assert<
      Equals<
        [
          ContentMetaWriteFields['summary'],
          ContentMetaWriteFields['cover'],
          ContentMetaWriteFields['og'],
          ContentMetaWriteFields['contentLanguage'],
        ],
        [string | undefined, string | undefined, string | null | undefined, string | null | undefined]
      >
    > = true
    const identityKeysKeepTheirShapes: Assert<
      Equals<
        [ContentMetaWriteFields['slug'], ContentMetaWriteFields['title'], ContentMetaWriteFields['id']],
        [string | undefined, string, number | undefined]
      >
    > = true
    const dateSpineStaysExplicit: Assert<Equals<ContentMetaWriteFields['publishedAt'], Date | null | undefined>> = true
    expect(booleansParseToPlainBooleans).toBe(true)
    expect(transformedTextStaysOptionalAndPrecise).toBe(true)
    expect(identityKeysKeepTheirShapes).toBe(true)
    expect(dateSpineStaysExplicit).toBe(true)
  })
})

describe('content/meta-fields — contentMetaDtoFields', () => {
  it('projects the identity fields verbatim and nothing else', () => {
    const result = contentMetaDtoFields(rowFields)
    expect(result).toEqual({
      slug: 'hello-world',
      title: 'Hello World',
      summary: 'The summary',
      cover: '/images/cover.png',
      og: '/images/og.png',
      published: true,
      commentsEnabled: true,
      webmentionsEnabled: false,
      showToc: true,
      showUpdated: true,
      contentLanguage: 'zh-Hant-TW',
    })
    expect(Object.keys(result).sort()).toEqual([...IDENTITY_FIELDS].sort())
  })

  it('covers exactly the schema shape minus id and publishedAt (the date spine stays explicit)', () => {
    expect([...IDENTITY_FIELDS].sort()).toEqual(WIRE_META_FIELDS.filter((key) => key !== 'publishedAt').sort())
  })
})
