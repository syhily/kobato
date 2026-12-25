import type { ContentRow, PageMetaRow } from '@kobato/db/sqlite/types'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { describe, expect, it } from 'vitest'

const { toCmsPage } = await import('@kobato/server/domains/publishing/projection')

function metaRow(overrides: Partial<PageMetaRow> = {}): PageMetaRow {
  const now = overrides.createdAt ?? new Date('2026-05-01T00:00:00.000Z')
  return {
    id: overrides.id ?? 1,
    slug: overrides.slug ?? 'about',
    title: overrides.title ?? '关于我',
    summary: overrides.summary ?? '',
    cover: overrides.cover ?? '',
    og: overrides.og ?? null,
    published: overrides.published ?? true,
    commentsEnabled: overrides.commentsEnabled ?? true,
    webmentionsEnabled: overrides.webmentionsEnabled ?? true,
    showToc: overrides.showToc ?? false,
    showUpdated: overrides.showUpdated ?? false,
    contentLanguage: overrides.contentLanguage ?? null,
    showFriends: overrides.showFriends ?? false,
    publishedAt: overrides.publishedAt ?? now,
    publishedRevisionId: overrides.publishedRevisionId ?? null,
    firstPublishedAt: overrides.firstPublishedAt ?? null,
    authorId: overrides.authorId ?? null,
    createdAt: now,
    updatedAt: overrides.updatedAt ?? now,
    deletedAt: overrides.deletedAt ?? null,
  }
}

function contentRow(overrides: Partial<ContentRow> = {}): ContentRow {
  const now = overrides.createdAt ?? new Date('2026-05-01T00:00:00.000Z')
  return {
    id: overrides.id ?? 100,
    type: overrides.type ?? 'page',
    ownerId: overrides.ownerId ?? 1,
    revisionNo: overrides.revisionNo ?? 1,
    status: overrides.status ?? 'draft',
    body: overrides.body ?? [],
    imageSources: overrides.imageSources ?? [],
    headings: overrides.headings ?? [],
    bodyHtml: overrides.bodyHtml ?? null,
    bodyText: overrides.bodyText ?? null,
    bodyHtmlFeed: overrides.bodyHtmlFeed ?? null,
    authorId: overrides.authorId ?? null,
    clientRevisionToken: overrides.clientRevisionToken ?? '00000000-0000-0000-0000-000000000001',
    createdAt: now,
    updatedAt: overrides.updatedAt ?? now,
  }
}

describe('pages/descriptor — toCmsPage', () => {
  it('returns null body projections when there is no published revision', () => {
    const dto = toCmsPage(metaRow({ id: 1, publishedRevisionId: null }), null)
    expect(dto.bodyHtml).toBeNull()
    expect(dto.bodyHtmlFeed).toBeNull()
    expect(dto.bodyState).toBeNull()
    expect(dto.imageSources).toEqual([])
    expect(dto.headings).toEqual([])
    expect(dto.publishedRevisionId).toBeNull()
    expect(dto.permalink).toBe('/about')
  })

  it('joins the published revision projections when present', () => {
    const dto = toCmsPage(
      metaRow({ id: 1, publishedRevisionId: 200 }),
      contentRow({
        id: 200,
        bodyHtml: '<h2>Hi</h2>',
        bodyHtmlFeed: '<h2>Hi</h2>',
        imageSources: ['images/x.jpg'],
        headings: [{ depth: 2, text: 'Hi', slug: 'hi' }],
      }),
    )
    expect(dto.bodyHtml).toBe('<h2>Hi</h2>')
    expect(dto.bodyHtmlFeed).toBe('<h2>Hi</h2>')
    expect(dto.imageSources).toEqual(['images/x.jpg'])
    expect(dto.headings).toEqual([{ depth: 2, text: 'Hi', slug: 'hi' }])
    expect(dto.publishedRevisionId).toBe(200)
  })

  it('degrades a malformed jsonb body without throwing (no read path renders it)', () => {
    const dto = toCmsPage(
      metaRow({ id: 1, publishedRevisionId: 200 }),
      contentRow({ id: 200, body: [{ _type: 'unknown_block', payload: 'foo' }] }),
    )
    expect(dto.bodyHtml).toBeNull()
    expect(dto.bodyHtmlFeed).toBeNull()
    expect(dto.bodyState).toBeNull()
  })

  it('treats malformed imageSources as []', () => {
    const dto = toCmsPage(
      metaRow({ id: 1, publishedRevisionId: 200 }),
      contentRow({
        id: 200,
        body: [],
        imageSources: testFixture<ContentRow['imageSources']>(['ok.jpg', 42, null]),
      }),
    )
    expect(dto.imageSources).toEqual(['ok.jpg'])
  })

  it('treats malformed headings entries as skipped without failing the projection', () => {
    const dto = toCmsPage(
      metaRow({ id: 1, publishedRevisionId: 200 }),
      contentRow({
        id: 200,
        body: [],
        headings: testFixture<ContentRow['headings']>([
          { depth: 2, text: 'ok', slug: 'ok' },
          { depth: 'two', text: 'x' },
          null,
        ]),
      }),
    )
    expect(dto.headings).toEqual([{ depth: 2, text: 'ok', slug: 'ok' }])
  })
})
