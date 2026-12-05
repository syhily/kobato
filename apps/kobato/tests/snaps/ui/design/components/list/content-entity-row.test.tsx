import { renderInRouter, renderToHtml, stableHtml } from '@tests/utils/render'
import { PinIcon } from 'lucide-react'
import { describe, expect, it } from 'vitest'

import { ContentEntityRow, type ContentEntityRowFacts } from '@/ui/design/components/list/ContentEntityRow'
import { ContentEntityRowsSkeleton } from '@/ui/design/components/list/ContentEntityRowsSkeleton'
import { ContentEntityRowStatusPill } from '@/ui/design/components/list/ContentEntityRowStatusPill'

function makeRow(overrides: Partial<ContentEntityRowFacts> = {}): ContentEntityRowFacts {
  return {
    title: 'Row Title',
    cover: '/images/cover.png',
    deletedAt: null,
    published: true,
    publishedRevisionId: 'rev-1',
    commentPublicId: 'comment-public-7',
    commentCount: 3,
    ...overrides,
  }
}

describe('snapshot: ContentEntityRow', () => {
  it('renders a published row with cover, comments link and edit link', () => {
    const html = stableHtml(
      renderInRouter(<ContentEntityRow row={makeRow()} editTo="/editor/post/7" subtitle={<span>Row Subtitle</span>} />),
    )
    expect(html).toContain('Row Title')
    expect(html).toContain('Row Subtitle')
    expect(html).toContain('flex items-center gap-1.5"><a')
    expect(html).toContain('已发布')
    expect(html).not.toContain('data-deleted')
    expect(html).toContain('href="/editor/post/7"')
    expect(html).toContain('/admin/comments?pageKey=comment-public-7')
    expect(html).toContain('<img')
  })

  it('renders the draft rung of the status ladder', () => {
    const html = stableHtml(
      renderInRouter(<ContentEntityRow row={makeRow({ published: false })} editTo="/editor/post/7" subtitle={null} />),
    )
    expect(html).toContain('草稿')
    expect(html).not.toContain('已发布')
  })

  it('renders the draft-only rung of the status ladder', () => {
    const html = stableHtml(
      renderInRouter(
        <ContentEntityRow row={makeRow({ publishedRevisionId: null })} editTo="/editor/post/7" subtitle={null} />,
      ),
    )
    expect(html).toContain('仅草稿')
  })

  it('renders the deleted rung of the status ladder with data-deleted', () => {
    const html = stableHtml(
      renderInRouter(
        <ContentEntityRow
          row={makeRow({ deletedAt: '2024-03-01T00:00:00.000Z' })}
          editTo="/editor/post/7"
          subtitle={null}
        />,
      ),
    )
    expect(html).toContain('已删除')
    expect(html).toContain('data-deleted')
    expect(html).toContain('opacity-60')
  })

  it('lets the publishedStatus slot replace the published text', () => {
    const html = stableHtml(
      renderInRouter(
        <ContentEntityRow
          row={makeRow()}
          editTo="/editor/post/7"
          subtitle={null}
          publishedStatus={<ContentEntityRowStatusPill tone="warn">不列出</ContentEntityRowStatusPill>}
        />,
      ),
    )
    expect(html).toContain('不列出')
    expect(html).not.toContain('已发布')
  })

  it('renders the title adornment beside the title link', () => {
    const html = stableHtml(
      renderInRouter(
        <ContentEntityRow
          row={makeRow()}
          editTo="/editor/post/7"
          subtitle={null}
          titleAdornment={<PinIcon className="size-3.5 shrink-0 text-status-warn-fg" />}
        />,
      ),
    )
    expect(html).toContain('flex items-center gap-1.5"><a')
    expect(html).toContain('lucide-pin')
  })

  it('renders the placeholder icon when there is no cover', () => {
    const html = stableHtml(
      renderInRouter(<ContentEntityRow row={makeRow({ cover: '' })} editTo="/editor/post/7" subtitle={null} />),
    )
    expect(html).not.toContain('<img')
    expect(html).toContain('lucide-image')
  })
})

describe('snapshot: ContentEntityRowsSkeleton', () => {
  it('renders the requested number of divided rows', () => {
    const html = stableHtml(renderToHtml(<ContentEntityRowsSkeleton rows={2} />))
    expect(html).toContain('divide-y')
    expect((html.match(/data-slot="skeleton"/g) ?? []).length).toBe(12)
  })

  it('renders one row when asked for one', () => {
    const html = stableHtml(renderToHtml(<ContentEntityRowsSkeleton rows={1} />))
    expect((html.match(/data-slot="skeleton"/g) ?? []).length).toBe(6)
  })
})
