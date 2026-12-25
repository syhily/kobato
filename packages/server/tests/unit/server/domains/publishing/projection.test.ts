import type { ContentRow } from '@kobato/db/sqlite/types'
import type { MetaRowBase } from '@kobato/server/domains/publishing/meta-fields'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { emptyLexicalBody, lexicalBodyWith, lexicalParagraph } from '@kobato/server/tests/utils/lexical'
import { describe, expect, it } from 'vitest'

const { readHeadings, readRevisionProjection, toAdminMetaDto, toAdminRevisionDto } =
  await import('@kobato/server/domains/publishing/projection')

function revisionRow(overrides: Partial<ContentRow>): ContentRow {
  const now = overrides.createdAt ?? new Date('2026-05-01T00:00:00.000Z')
  return testFixture<ContentRow>({
    body: [],
    bodyHtml: null,
    bodyHtmlFeed: null,
    imageSources: [],
    headings: [],
    clientRevisionToken: '00000000-0000-0000-0000-000000000001',
    createdAt: now,
    updatedAt: overrides.updatedAt ?? now,
    ...overrides,
  })
}

describe('content/projection — readRevisionProjection (body routing)', () => {
  it('returns every field empty for a null revision', () => {
    expect(readRevisionProjection(null)).toEqual({
      bodyHtml: null,
      bodyHtmlFeed: null,
      bodyState: null,
      imageSources: [],
      headings: [],
    })
  })

  it('no longer surfaces legacy array bodies to any read path', () => {
    const body = [
      {
        _type: 'block',
        _key: 'b1',
        style: 'normal',
        children: [{ _type: 'span', _key: 's1', text: 'Hello' }],
        markDefs: [],
      },
    ]
    const result = readRevisionProjection(revisionRow({ body }))
    expect(result.bodyHtml).toBeNull()
    expect(result.bodyHtmlFeed).toBeNull()
    expect(result.bodyState).toBeNull()
  })

  it('no longer validates (or throws on) a corrupted legacy array body', () => {
    const result = readRevisionProjection(revisionRow({ body: [{ _type: 'nope' }] }))
    expect(result.bodyHtml).toBeNull()
    expect(result.bodyHtmlFeed).toBeNull()
    expect(result.bodyState).toBeNull()
  })

  it('surfaces the saved body_html / body_html_feed projections for Lexical rows', () => {
    const state = emptyLexicalBody()
    const result = readRevisionProjection(
      revisionRow({ body: state, bodyHtml: '<p>hi</p>', bodyHtmlFeed: '<p>hi</p>' }),
    )
    expect(result.bodyHtml).toBe('<p>hi</p>')
    expect(result.bodyHtmlFeed).toBe('<p>hi</p>')
    expect(result.bodyState).toBeNull()
  })

  it('parses the Lexical state for the compute-on-read fallback when a projection column is NULL', () => {
    const state = lexicalBodyWith([lexicalParagraph('hello')])
    const result = readRevisionProjection(revisionRow({ body: state, bodyHtml: null, bodyHtmlFeed: null }))
    expect(result.bodyHtml).toBeNull()
    expect(result.bodyHtmlFeed).toBeNull()
    expect(result.bodyState).toEqual(state)
  })

  it('degrades to empty output for an unparseable blob — never throws', () => {
    const result = readRevisionProjection(revisionRow({ body: { root: 'broken' }, bodyHtml: null }))
    expect(result.bodyHtml).toBeNull()
    expect(result.bodyHtmlFeed).toBeNull()
    expect(result.bodyState).toBeNull()
  })
})

describe('content/projection — readHeadings', () => {
  it('returns empty array for non-array input', () => {
    expect(readHeadings(null)).toEqual([])
    expect(readHeadings(undefined)).toEqual([])
    expect(readHeadings('string')).toEqual([])
    expect(readHeadings(42)).toEqual([])
  })

  it('returns empty array for empty array input', () => {
    expect(readHeadings([])).toEqual([])
  })

  it('filters out entries that are not objects', () => {
    expect(readHeadings([null, 42, 'str', true])).toEqual([])
  })

  it('filters out entries missing depth or text', () => {
    const input = [{ depth: 2 }, { text: 'Hi' }, { depth: 'not-number', text: 'Hi' }]
    expect(readHeadings(input)).toEqual([])
  })

  it('returns valid headings with slug when provided', () => {
    const input = [{ depth: 2, text: 'Introduction', slug: 'introduction' }]
    expect(readHeadings(input)).toEqual([{ depth: 2, text: 'Introduction', slug: 'introduction' }])
  })

  it('defaults slug to empty string when not a string', () => {
    const input = [{ depth: 1, text: 'Title', slug: 123 }]
    expect(readHeadings(input)).toEqual([{ depth: 1, text: 'Title', slug: '' }])
  })

  it('defaults slug to empty string when missing', () => {
    const input = [{ depth: 3, text: 'Section' }]
    expect(readHeadings(input)).toEqual([{ depth: 3, text: 'Section', slug: '' }])
  })

  it('filters mixed valid and invalid entries', () => {
    const input = [
      { depth: 2, text: 'Valid', slug: 'valid' },
      { depth: 'two', text: 'Invalid depth' },
      { depth: 1, text: 42 },
      { depth: 3, text: 'Also Valid' },
    ]
    expect(readHeadings(input)).toEqual([
      { depth: 2, text: 'Valid', slug: 'valid' },
      { depth: 3, text: 'Also Valid', slug: '' },
    ])
  })
})

describe('content/projection — toAdminRevisionDto', () => {
  it('stringifies bigint ids and ISO-encodes timestamps', () => {
    const dto = toAdminRevisionDto(
      revisionRow({
        id: 12345,
        revisionNo: 7,
        status: 'published',
        body: lexicalBodyWith([lexicalParagraph('Hi')]),
        authorId: 99,
      }),
    )
    expect(dto.id).toBe('12345')
    expect(dto.revisionNo).toBe(7)
    expect(dto.status).toBe('published')
    expect(dto.authorId).toBe('99')
    expect(typeof dto.createdAt).toBe('string')
    expect(dto.createdAt.endsWith('Z')).toBe(true)
  })

  it('throws on malformed body so the editor never hydrates with garbage', () => {
    expect(() =>
      toAdminRevisionDto(revisionRow({ body: testFixture<ContentRow['body']>({ root: { type: 'root' } }) })),
    ).toThrow()
  })

  it('coalesces unknown statuses to draft (defensive)', () => {
    const dto = toAdminRevisionDto(
      revisionRow({ status: testFixture<ContentRow['status']>('somethingElse'), body: emptyLexicalBody() }),
    )
    expect(dto.status).toBe('draft')
  })
})

describe('content/projection — toAdminMetaDto', () => {
  const metaRow: MetaRowBase & { authorName?: string | null } = {
    id: 7,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-03T00:00:00.000Z'),
    deletedAt: null,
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
    publishedRevisionId: 42,
    firstPublishedAt: new Date('2026-01-02T03:04:05.000Z'),
    authorId: 3,
    authorName: 'Yufan',
  }

  it('projects every shared metadata field and stringifies the identity spine', () => {
    expect(toAdminMetaDto(metaRow)).toEqual({
      id: '7',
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
      publishedAt: '2026-01-02T03:04:05.000Z',
      publishedRevisionId: '42',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-03T00:00:00.000Z',
      deletedAt: null,
      authorId: '3',
      authorName: 'Yufan',
      commentCount: 0,
      commentPublicId: '',
    })
  })

  it('keeps nullable spine fields null and coalesces absent engagement, never carrying row-only fields', () => {
    const dto = toAdminMetaDto(
      {
        ...metaRow,
        deletedAt: new Date('2026-02-01T00:00:00.000Z'),
        publishedRevisionId: null,
        authorId: null,
      },
      { commentCount: 12, commentPublicId: 'c-1' },
    )
    expect(dto.deletedAt).toBe('2026-02-01T00:00:00.000Z')
    expect(dto.publishedRevisionId).toBeNull()
    expect(dto.authorId).toBeNull()
    expect(dto.authorName).toBe('Yufan')
    expect(dto.commentCount).toBe(12)
    expect(dto.commentPublicId).toBe('c-1')
    expect('firstPublishedAt' in dto).toBe(false)
  })

  it('defaults an absent authorName to null', () => {
    const { authorName: _authorName, ...row } = metaRow
    expect(toAdminMetaDto(row).authorName).toBeNull()
  })
})
