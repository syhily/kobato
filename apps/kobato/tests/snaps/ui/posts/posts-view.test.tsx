import { typedQueryMocks } from '@tests/utils/query-mocks'
import { renderToHtml, stableHtml, renderInRouter } from '@tests/utils/render'
import { describe, expect, it, vi } from 'vitest'

import { ImageField } from '@/ui/editor-meta/ImageField'
import { PublishStatusRow } from '@/ui/editor-meta/PublishStatusRow'
import { PostsView } from '@/ui/posts/PostsView'

const queryMocks = typedQueryMocks()

queryMocks.infinite = {
  data: undefined,
  isLoading: true,
  error: null,
  hasNextPage: false,
  isFetchingNextPage: false,
  fetchNextPage: vi.fn(),
  isPending: false,
  isFetching: false,
  isError: false,
  isFetchNextPageError: false,
  refetch: vi.fn(),
}

queryMocks.query = {
  data: null,
  isPending: false,
  isFetching: false,
  error: null,
  refetch: vi.fn(),
  isLoading: false,
  isError: false,
}

describe('snapshot: PostsView', () => {
  it('renders list chrome and skeleton while the initial query is pending', () => {
    const html = stableHtml(renderInRouter(<PostsView />, '/admin/posts'))
    expect(html).toContain('文章管理')
    expect(html).toContain('新建文章')
    expect(html).toContain('skeleton')
  })

  it('renders the pill-bar trigger and the sort select while loading', () => {
    const html = stableHtml(renderInRouter(<PostsView />, '/admin/posts'))
    expect(html).toContain('筛选')
    expect(html).toContain('最新发布')
  })

  it('renders the sort select trigger with the filled outline button appearance matching size=sm buttons', () => {
    const html = stableHtml(renderInRouter(<PostsView />, '/admin/posts'))
    const triggerTag = /<button[^>]*data-slot="select-trigger"[^>]*>/.exec(html)?.[0] ?? ''
    expect(triggerTag).not.toBe('')
    const classes = (/\bclass="([^"]*)"/.exec(triggerTag)?.[1] ?? '').split(/\s+/)
    expect(triggerTag).toContain('data-size="sm"')
    expect(classes).toContain('h-9')
    expect(classes).toContain('bg-background')
    expect(classes).toContain('font-medium')
    expect(classes).not.toContain('bg-transparent')
  })

  it('seeds a status pill from the URL search params', () => {
    const html = stableHtml(renderInRouter(<PostsView />, '/admin/posts?status=draft'))
    expect(html).toContain('状态')
    expect(html).toContain('草稿')
    expect(html).toContain('添加筛选')
    expect(html).toContain('清除')
  })
})

describe('snapshot: ImageField (post meta)', () => {
  it('renders the label, URL toggle and empty-state affordance when value is empty', () => {
    const html = stableHtml(
      renderToHtml(
        <ImageField
          id="post-cover"
          label="封面图"
          value=""
          onChange={() => undefined}
          aspect="aspect-[16/9]"
          urlPlaceholder="https://… 或从图片库挑选"
          emptyHint="点击此处上传封面，或粘贴一张图片 URL。"
        />,
      ),
    )
    expect(html).toContain('封面图')
    expect(html).toContain('（可选）')
    expect(html).toContain('点击此处上传封面，或粘贴一张图片 URL。')
  })

  it('renders a preview and the clear affordance when a value is set', () => {
    const html = stableHtml(
      renderToHtml(
        <ImageField
          id="post-cover"
          label="封面图"
          value="/images/cover.png"
          onChange={() => undefined}
          aspect="aspect-[16/9]"
          urlPlaceholder="https://…"
        />,
      ),
    )
    expect(html).toContain('封面图')
    expect(html).toContain('/images/cover.png')
    expect(html).toContain('清空 封面图')
  })
})

describe('snapshot: PublishStatusRow (post meta)', () => {
  it('renders the never-saved badge and the publish-mode radios', () => {
    const html = stableHtml(
      renderToHtml(
        <PublishStatusRow
          status="never-saved"
          revisionSummary={null}
          saveStatus={{ kind: 'unsaved' }}
          publishedAt=""
          onChangePublishedAt={() => undefined}
        />,
      ),
    )
    expect(html).toContain('发布状态')
    expect(html).toContain('尚未保存')
    expect(html).toContain('立即发布')
    expect(html).toContain('定时发布')
    expect(html).toContain('未保存')
  })

  it('renders the live badge for an already-published post', () => {
    const html = stableHtml(
      renderToHtml(
        <PublishStatusRow
          status="live"
          revisionSummary={{ kind: 'published-current', revisionNo: 3 }}
          saveStatus={{ kind: 'saved', atMs: 1_700_000_000_000 }}
          publishedAt=""
          onChangePublishedAt={() => undefined}
        />,
      ),
    )
    expect(html).toContain('已发布')
    expect(html).toContain('立即发布')
  })

  it('renders a scheduled publish hint when publishedAt is set', () => {
    const html = stableHtml(
      renderToHtml(
        <PublishStatusRow
          status="scheduled"
          revisionSummary={null}
          saveStatus={{ kind: 'unsaved' }}
          publishedAt="2099-01-01T09:00"
          onChangePublishedAt={() => undefined}
        />,
      ),
    )
    expect(html).toContain('定时发布')
    expect(html).toContain('2099/1/1 09:00')
    expect(html).toContain('点击「发布草稿」会按上述时间上线')
  })

  it('renders a save-result warning in the save-status line', () => {
    const html = stableHtml(
      renderToHtml(
        <PublishStatusRow
          status="live"
          revisionSummary={null}
          saveStatus={{ kind: 'warning', message: '图片库同步失败，部分图片可能无法正常显示。' }}
          publishedAt=""
          onChangePublishedAt={() => undefined}
        />,
      ),
    )
    expect(html).toContain('图片库同步失败，部分图片可能无法正常显示。')
  })
})
