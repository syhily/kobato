import type { Comments as CommentsData } from '@kobato/api/contracts/public/comments'

import { makeComment } from '@kobato/api/tests/utils/catalog'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/base/tests/utils/blog-settings'
import { mockTanstackQuery } from '@kobato/test/mock-react-query'
import { BlogSettingsProvider } from '@kobato/ui/lib/blog-settings-context'
import { wrapWithI18n } from '@kobato/ui/tests/utils/i18n-render'
// @vitest-environment happy-dom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { Comments } from '@/ui/comments/Comments'

mockTanstackQuery()

vi.mock('@kobato/ui/components/CommentMarkdownEditor', () => ({
  CommentMarkdownEditor: ({ ariaLabel }: { ariaLabel: string }) => (
    <textarea data-comment-editor data-testid="composer" aria-label={ariaLabel} />
  ),
}))

const commentsData: CommentsData = { count: 2, roots_count: 1 }

const child = makeComment({ id: '2', rid: 1, rootId: '1', name: 'Bob', userId: '11' })
const items = [makeComment({ id: '1', name: 'Alice', userId: '10', children: [child] })]

function renderComments() {
  const router = createMemoryRouter(
    [
      {
        id: 'root',
        path: '*',
        element: wrapWithI18n(
          <BlogSettingsProvider value={TEST_BLOG_SETTINGS_BUNDLE}>
            <Comments commentKey="/posts/hello" comments={commentsData} items={items} />
          </BlogSettingsProvider>,
          { locale: 'zh-CN' },
        ),
      },
    ],
    { hydrationData: { loaderData: { root: {} } } },
  )
  return render(<RouterProvider router={router} />)
}

beforeAll(() => {
  window.HTMLElement.prototype.scrollIntoView = vi.fn()
})

describe('Comments — clicking 回复 activates the inline editor', () => {
  it('mounts the reply form under the target comment and focuses the textarea', async () => {
    renderComments()

    const respondBefore = document.getElementById('respond')!
    expect(document.getElementById('user-comment-2')!.parentElement!.contains(respondBefore)).toBe(false)

    fireEvent.click(screen.getAllByText('回复')[1])

    const composer = await waitFor(() => screen.getByTestId('composer'))
    const target = document.getElementById('user-comment-2')!
    const respond = document.getElementById('respond')!
    expect(target.parentElement!.contains(respond)).toBe(true)
    expect(document.querySelectorAll('#respond')).toHaveLength(1)

    await waitFor(() => expect(document.activeElement).toBe(composer))
    expect(composer).toHaveAttribute('aria-label', '评论内容')
  })

  it('renders the top-level form in place while no reply target is active', () => {
    renderComments()

    const respond = document.getElementById('respond')!
    expect(document.getElementById('user-comment-1')!.contains(respond)).toBe(false)
    expect(screen.getByTestId('composer')).toBeTruthy()
  })
})
