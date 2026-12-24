import type { RouteSeoOptions } from '../../../../../src/floor/catalog/seo/meta'

const metaOf = (seo?: RouteSeoOptions) => routeMeta(seo, TEST_BLOG_SETTINGS_BUNDLE)

import { describe, expect, it } from 'vitest'

import { routeMeta } from '../../../../../src/floor/catalog/seo/meta'
import { TEST_BLOG_SETTINGS_BUNDLE } from '../../../../utils/blog-settings'

describe('snapshot: SEO meta head', () => {
  it('default (home / website) head', () => {
    const meta = metaOf()
    expect(meta).toMatchSnapshot()
  })

  it('post detail head includes article:tag entries', () => {
    const meta = metaOf({
      title: '测试文章',
      description: 'summary text',
      pageUrl: '/posts/hello',
      canonical: true,
      variant: {
        kind: 'post',
        article: {
          date: new Date('2024-01-02T03:04:05.000Z'),
          updated: new Date('2024-02-03T00:00:00.000Z'),
          category: '技术',
          tags: ['typescript', 'react'],
        },
      },
    })
    expect(meta).toMatchSnapshot()
  })

  it('listing head with paging links + noindex', () => {
    const meta = metaOf({
      title: '归档',
      pageUrl: '/archives/page/2',
      canonical: true,
      noindex: true,
      prevUrl: '/archives',
      nextUrl: '/archives/page/3',
    })
    expect(meta).toMatchSnapshot()
  })
})
