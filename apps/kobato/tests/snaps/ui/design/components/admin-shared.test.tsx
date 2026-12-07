// @vitest-environment happy-dom
import { parseFragment, renderToHtml, stableHtml } from '@tests/utils/render'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ConfirmDialog } from '@/ui/design/components/ConfirmDialog'
import { AdminListPage } from '@/ui/design/components/list/AdminListPage'
import { SearchShortcutHint } from '@/ui/design/components/SearchShortcutHint'

describe('snapshot: AdminListPage', () => {
  it('renders header with title and description', () => {
    const html = stableHtml(
      renderToHtml(
        <AdminListPage>
          <AdminListPage.Header title="文章" description="管理已发布与草稿文章。">
            <button type="button">新建</button>
          </AdminListPage.Header>
        </AdminListPage>,
      ),
    )
    expect(html).toContain('文章')
    expect(html).toContain('管理已发布与草稿文章')
    expect(html).toContain('新建')
  })

  it('renders a zero meta beside the heading, outside the h1', () => {
    const html = stableHtml(
      renderToHtml(
        <AdminListPage>
          <AdminListPage.Header title="文章" meta={0} />
        </AdminListPage>,
      ),
    )
    const heading = parseFragment(html).querySelector('h1')
    expect(heading!.textContent).toBe('文章')
    expect(heading!.nextElementSibling!.textContent).toBe('0')
  })

  it('renders the toolbar as a card shell around its children', () => {
    const html = stableHtml(
      renderToHtml(
        <AdminListPage>
          <AdminListPage.Toolbar>
            <select>
              <option>全部</option>
            </select>
          </AdminListPage.Toolbar>
        </AdminListPage>,
      ),
    )
    expect(html).toContain('全部')
  })
})

describe('snapshot: ConfirmDialog', () => {
  it('renders closed state without state', () => {
    const html = stableHtml(renderToHtml(<ConfirmDialog state={null} onClose={() => undefined} />))
    expect(html).toBe('')
  })
})

describe('snapshot: SearchShortcutHint', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('renders Ctrl K hint on non-Mac platforms', () => {
    vi.stubGlobal('navigator', { platform: 'Win32' })
    const html = stableHtml(renderToHtml(<SearchShortcutHint />))
    expect(html).toContain('Ctrl')
    expect(html).toContain('K')
    expect(html).toContain('快捷键：Ctrl K')
  })

  it('renders the Ctrl K server fallback on Mac platforms', () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel' })
    const html = stableHtml(renderToHtml(<SearchShortcutHint />))
    expect(html).toContain('Ctrl')
    expect(html).toContain('K')
    expect(html).toContain('快捷键：Ctrl K')
  })
})
