import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { asRoute } from '@kobato/test/route-test-utils'
import { renderInRouter, stableHtml, testQueryClient } from '@tests/utils/render'
import { describe, expect, it } from 'vitest'

import PostsAnalyticsRoute from '@/routes/admin/posts/analytics'

describe('snapshot: routes/admin/posts/analytics', () => {
  it('renders the post analytics route from query cache', () => {
    testQueryClient.clear()
    testQueryClient.setQueryData(
      orpcQuery.admin.posts.analytics.queryOptions({ input: { postId: 7, search: '' } }).queryKey,
      {
        post: {
          id: '7',
          slug: 'hello-post',
          title: 'Hello Post',
          summary: 'summary',
          cover: '/images/cover.png',
          og: null,
          published: true,
          commentsEnabled: true,
          webmentionsEnabled: true,
          contentLanguage: null,
          categoryId: null,
          showToc: true,
          showUpdated: false,
          visible: true,
          publishedAt: '2024-01-01T00:00:00.000Z',
          publishedRevisionId: 'revision-1',
          createdAt: '2024-01-01T00:00:00.000Z',
          updatedAt: '2024-01-02T00:00:00.000Z',
          deletedAt: null,
          category: 'general',
          tags: [],
          alias: [],
          authorId: null,
          authorName: 'author',
          pinnedAt: null,
          firstPublishedAt: '2024-01-01T00:00:00.000Z',
          commentCount: 0,
          commentPublicId: '',
        },
        counters: { visits: 0, visitors: 0, referers: 0 },
        initialMetrics: {},
      },
    )
    const Route = asRoute(PostsAnalyticsRoute)
    const html = stableHtml(renderInRouter(<Route params={{ postId: '7' }} />, '/admin/posts/7/analytics'))
    expect(html).toContain('文章分析')
    expect(html).toContain('Hello Post')
  })
})
