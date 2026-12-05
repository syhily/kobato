import type { AdminMetaBaseDto, ContentMetaFieldKey } from '@kobato/api/contracts/admin/content-admin-base'

import { upsertMetaBaseSchema } from '@kobato/api/contracts/admin/content-admin-base'
import { describe, expect, it } from 'vitest'

import type { ContentMetaDraftFields } from '@/ui/editor-meta/content-meta-draft'

import { contentMetaPayloadFields } from '@/ui/editor-meta/build-content-meta-payload'
import { contentMetaDraftOf, EMPTY_CONTENT_META_DRAFT } from '@/ui/editor-meta/content-meta-draft'
import { futureLocalInputValueOrEmpty } from '@/ui/editor-shell/editor-datetime'

const draftCarriesEveryMetadataField: ContentMetaFieldKey extends keyof ContentMetaDraftFields ? true : never = true
const draftBooleansAreBooleans: ContentMetaDraftFields['commentsEnabled'] extends boolean ? true : never = true
const draftStringsAreStrings: ContentMetaDraftFields['og'] extends string ? true : never = true

type ContentMetaPayloadFields = ReturnType<typeof contentMetaPayloadFields>
const payloadOmitsId: 'id' extends keyof ContentMetaPayloadFields ? never : true = true
const payloadOmitsPublished: 'published' extends keyof ContentMetaPayloadFields ? never : true = true
const payloadOmitsPublishedAt: 'publishedAt' extends keyof ContentMetaPayloadFields ? never : true = true

const WIRE_META_FIELDS = Object.keys(upsertMetaBaseSchema.shape)
  .filter((key) => key !== 'id')
  .sort()
const PAYLOAD_EXCLUDED_FIELDS = new Set(['published', 'publishedAt'])

const dto: AdminMetaBaseDto = {
  id: '7',
  slug: 'hello-world',
  title: 'Hello World',
  summary: 'The summary',
  cover: '/images/cover.png',
  og: '/images/og.png',
  published: true,
  commentsEnabled: false,
  webmentionsEnabled: true,
  showToc: true,
  showUpdated: false,
  contentLanguage: 'zh-Hant-TW',
  publishedAt: '2099-06-01T08:00:00.000Z',
  publishedRevisionId: '42',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-03T00:00:00.000Z',
  deletedAt: null,
  authorId: null,
  authorName: null,
  commentCount: 0,
  commentPublicId: '',
}

describe('editor-meta/content-meta-draft — ContentMetaDraftFields', () => {
  it('derives a form-shaped field for every shared wire metadata field', () => {
    expect(draftCarriesEveryMetadataField).toBe(true)
    expect(draftBooleansAreBooleans).toBe(true)
    expect(draftStringsAreStrings).toBe(true)
  })

  it('carries exactly the schema shape minus id, straight from upsertMetaBaseSchema', () => {
    expect(Object.keys(EMPTY_CONTENT_META_DRAFT).sort()).toEqual(WIRE_META_FIELDS)
  })

  it('seeds the shared empty draft with the documented defaults', () => {
    expect(EMPTY_CONTENT_META_DRAFT).toEqual({
      slug: '',
      title: '',
      summary: '',
      cover: '',
      og: '',
      published: false,
      commentsEnabled: true,
      webmentionsEnabled: true,
      showToc: false,
      showUpdated: false,
      contentLanguage: '',
      publishedAt: '',
    })
  })
})

describe('editor-meta/content-meta-draft — contentMetaDraftOf', () => {
  it('maps the admin dto base onto draft form values', () => {
    expect(contentMetaDraftOf(dto)).toEqual({
      slug: 'hello-world',
      title: 'Hello World',
      summary: 'The summary',
      cover: '/images/cover.png',
      og: '/images/og.png',
      published: true,
      commentsEnabled: false,
      webmentionsEnabled: true,
      showToc: true,
      showUpdated: false,
      contentLanguage: 'zh-Hant-TW',
      publishedAt: futureLocalInputValueOrEmpty('2099-06-01T08:00:00.000Z'),
    })
  })

  it('collapses nullable og / contentLanguage to the empty sentinel and a past publishedAt to empty', () => {
    const draft = contentMetaDraftOf({
      ...dto,
      og: null,
      contentLanguage: null,
      publishedAt: '2001-01-01T00:00:00.000Z',
    })
    expect(draft.og).toBe('')
    expect(draft.contentLanguage).toBe('')
    expect(draft.publishedAt).toBe('')
  })
})

describe('editor-meta/build-content-meta-payload — contentMetaPayloadFields', () => {
  it('trims the text fields and carries the toggles onto the wire base', () => {
    const draft: ContentMetaDraftFields = {
      ...EMPTY_CONTENT_META_DRAFT,
      slug: '  hello-world  ',
      title: '  Hello  ',
      summary: ' summary ',
      cover: ' /cover.png ',
      og: '/og.png',
      commentsEnabled: false,
      showToc: true,
    }
    expect(contentMetaPayloadFields(draft)).toEqual({
      slug: 'hello-world',
      title: 'Hello',
      summary: 'summary',
      cover: '/cover.png',
      og: '/og.png',
      commentsEnabled: false,
      webmentionsEnabled: true,
      showToc: true,
      showUpdated: false,
      contentLanguage: null,
    })
  })

  it('sends an empty og as null and omits slug when the draft leaves it blank', () => {
    const payload = contentMetaPayloadFields({ ...EMPTY_CONTENT_META_DRAFT, og: '   ' })
    expect(payload.og).toBeNull()
    expect('slug' in payload).toBe(false)
  })

  it('maps a blank contentLanguage to null and sends a valid trimmed tag verbatim', () => {
    expect(contentMetaPayloadFields(EMPTY_CONTENT_META_DRAFT).contentLanguage).toBeNull()
    expect(
      contentMetaPayloadFields({ ...EMPTY_CONTENT_META_DRAFT, contentLanguage: ' zh-hant-tw ' }).contentLanguage,
    ).toBe('zh-hant-tw')
    expect(
      'contentLanguage' in contentMetaPayloadFields({ ...EMPTY_CONTENT_META_DRAFT, contentLanguage: 'zh_CN' }),
    ).toBe(false)
  })

  it('never carries the entity extras or the publish state', () => {
    const payload = contentMetaPayloadFields({ ...EMPTY_CONTENT_META_DRAFT, published: true })
    expect(payloadOmitsId).toBe(true)
    expect(payloadOmitsPublished).toBe(true)
    expect(payloadOmitsPublishedAt).toBe(true)
    expect('published' in payload).toBe(false)
    expect('id' in payload).toBe(false)
    expect('publishedAt' in payload).toBe(false)
  })

  it('covers exactly the schema shape minus id and the intentionally excluded publish fields', () => {
    const payload = contentMetaPayloadFields({ ...EMPTY_CONTENT_META_DRAFT, slug: 'x' })
    expect(Object.keys(payload).sort()).toEqual(WIRE_META_FIELDS.filter((key) => !PAYLOAD_EXCLUDED_FIELDS.has(key)))
  })
})
