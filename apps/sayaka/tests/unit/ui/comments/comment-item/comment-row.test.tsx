// @vitest-environment happy-dom

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { makeComment } from '@kobato/api/tests/utils/catalog'
import { BlogSettingsProvider } from '@kobato/sdk/document/blog-settings-context'
import { mockTanstackQuery } from '@kobato/test/mock-react-query'
import { act } from '@testing-library/react'
import { makeLeafContext } from '@tests/utils/comments-leaf'
import { renderWithI18n } from '@tests/utils/i18n-render'
import { describe, expect, it } from 'vitest'

import { flashCommentTarget, getCommentFlashSnapshot } from '@/ui/comments/comment-item/comment-flash'
import { CommentRow } from '@/ui/comments/comment-item/CommentRow'

mockTanstackQuery()

function renderRow() {
  const LeafContext = makeLeafContext()
  return renderWithI18n(
    <BlogSettingsProvider value={TEST_BLOG_SETTINGS_BUNDLE}>
      <LeafContext>
        <CommentRow comment={makeComment({ id: '42' })} depth={1} />
      </LeafContext>
    </BlogSettingsProvider>,
  )
}

function article(container: HTMLElement): HTMLElement {
  const el = container.querySelector<HTMLElement>('article.comment-body')
  expect(el).not.toBeNull()
  return el!
}

describe('CommentRow flash class', () => {
  it('renders without the flash class and gains it only when the store flashes its id', () => {
    const { container } = renderRow()
    expect(article(container).className).not.toContain('active')

    act(() => {
      flashCommentTarget('42')
    })
    expect(article(container).className).toContain('active')

    act(() => {
      flashCommentTarget('other')
    })
    expect(article(container).className).not.toContain('active')
    expect(getCommentFlashSnapshot()).toBe('other')
  })
})
