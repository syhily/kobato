// @vitest-environment happy-dom

import type { ReactNode } from 'react'

import { Table } from '@kobato/sdk/document/ui/table'
import { fireEvent, render, screen } from '@testing-library/react'
import { makeList } from '@tests/utils/admin-list-fixture'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { describe, expect, it, vi } from 'vitest'

import type {
  AdminInfiniteListBodyList,
  AdminInfiniteListBodyRows,
} from '@/ui/design/components/list/AdminInfiniteListBody'

import { AdminInfiniteListBody } from '@/ui/design/components/list/AdminInfiniteListBody'

interface Probe {
  id: string
  name: string
}

const ROWS: Probe[] = [
  { id: 'a', name: 'Alpha' },
  { id: 'b', name: 'Beta' },
]

interface DivideOverrides {
  error?: (error: Error, retry: () => void) => ReactNode
}

function renderDivideBody(list: AdminInfiniteListBodyList<Probe>, overrides: DivideOverrides = {}) {
  return render(
    wrapWithI18n(
      <AdminInfiniteListBody
        list={list}
        noun="admin.list.noun.posts"
        skeleton={<div data-testid="probe-skeleton" />}
        empty={{ icon: <span data-testid="probe-icon" />, title: '暂无文章' }}
        rowKey={(row) => row.id}
        error={overrides.error}
      >
        {(row) => <div data-testid={`probe-row-${row.id}`}>{row.name}</div>}
      </AdminInfiniteListBody>,
    ),
  )
}

function renderTableBody(list: AdminInfiniteListBodyList<Probe>, skeleton: ReactNode) {
  return render(
    wrapWithI18n(
      <Table>
        <AdminInfiniteListBody
          list={list}
          noun="admin.list.noun.posts"
          skeleton={skeleton}
          empty={{ icon: <span data-testid="probe-icon" />, title: '暂无文章' }}
          rowKey={(row) => row.id}
          container="table"
          columns={4}
        >
          {(row) => (
            <tr data-testid={`probe-row-${row.id}`}>
              <td>{row.name}</td>
            </tr>
          )}
        </AdminInfiniteListBody>
      </Table>,
    ),
  )
}

describe('contract: AdminInfiniteListBody branch selection', () => {
  it('renders only the skeleton while the list is loading', () => {
    renderDivideBody(makeList<Probe>({ isLoading: true }))
    expect(screen.getByTestId('probe-skeleton')).toBeTruthy()
    expect(screen.queryByTestId('probe-row-a')).toBeNull()
    expect(screen.queryByText('暂无文章')).toBeNull()
    expect(screen.queryByText('已加载全部文章')).toBeNull()
  })

  it('renders the Empty composition with the given icon and title when there are no rows', () => {
    const { container } = renderDivideBody(makeList<Probe>())
    expect(container.querySelector('[data-slot="empty"]')).toBeTruthy()
    expect(container.querySelector('[data-slot="empty-icon"]')!.contains(screen.getByTestId('probe-icon'))).toBe(true)
    expect(screen.getByText('暂无文章')).toBeTruthy()
    expect(screen.queryByTestId('probe-skeleton')).toBeNull()
    expect(screen.queryByText('已加载全部文章')).toBeNull()
  })

  it('omits the icon media slot when the empty descriptor has no icon', () => {
    render(
      wrapWithI18n(
        <AdminInfiniteListBody
          list={makeList<Probe>()}
          noun="admin.list.noun.posts"
          skeleton={null}
          empty={{ title: '暂无执行记录' }}
          rowKey={(row) => row.id}
        >
          {(row) => <div data-testid={`probe-row-${row.id}`}>{row.name}</div>}
        </AdminInfiniteListBody>,
      ),
    )
    expect(screen.getByText('暂无执行记录')).toBeTruthy()
    expect(screen.queryByTestId('probe-icon')).toBeNull()
  })

  it('renders rows through the divide container with the row callback and no footer while pages remain', () => {
    const { container } = renderDivideBody(makeList<Probe>({ rows: ROWS, hasNextPage: true }))
    const divide = container.querySelector('div.divide-y')
    expect(divide).toBeTruthy()
    expect(divide!.contains(screen.getByTestId('probe-row-a'))).toBe(true)
    expect(divide!.contains(screen.getByTestId('probe-row-b'))).toBe(true)
    expect(screen.queryByText('已加载全部文章')).toBeNull()
    expect(screen.queryByText('加载中…')).toBeNull()
  })

  it('shows the exhausted footer copy when the rows end and no page remains', () => {
    renderDivideBody(makeList<Probe>({ rows: ROWS, hasNextPage: false }))
    expect(screen.getByText('已加载全部文章')).toBeTruthy()
  })

  it('shows the loading copy while the next page is fetching', () => {
    renderDivideBody(makeList<Probe>({ rows: ROWS, hasNextPage: true, isFetchingNextPage: true }))
    expect(screen.getByText('加载中…')).toBeTruthy()
    expect(screen.queryByText('已加载全部文章')).toBeNull()
  })

  it('renders the error slot with the error and wires retry to the list reset', () => {
    const reset = vi.fn()
    renderDivideBody(makeList<Probe>({ error: new Error('boom'), reset }), {
      error: (loadError, retry) => (
        <button type="button" onClick={retry}>
          {loadError.message}
        </button>
      ),
    })
    const button = screen.getByRole('button', { name: 'boom' })
    expect(reset).not.toHaveBeenCalled()
    fireEvent.click(button)
    expect(reset).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('probe-skeleton')).toBeNull()
  })

  it('falls through to the rows branch when the list errors without an error slot', () => {
    renderDivideBody(makeList<Probe>({ rows: ROWS, error: new Error('boom') }))
    expect(screen.getByTestId('probe-row-a')).toBeTruthy()
    expect(screen.getByTestId('probe-row-b')).toBeTruthy()
  })
})

describe('contract: AdminInfiniteListBody default failed load', () => {
  it('renders the load-failed state instead of the Empty state when the first page fails without a slot', () => {
    const { container } = renderDivideBody(makeList<Probe>({ error: new Error('网络中断') }))
    expect(container.querySelector('[data-slot="empty"]')).toBeTruthy()
    expect(screen.getByText('加载文章失败')).toBeTruthy()
    expect(screen.getByText('网络中断')).toBeTruthy()
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy()
    expect(screen.queryByText('暂无文章')).toBeNull()
    expect(screen.queryByTestId('probe-icon')).toBeNull()
  })

  it('wires the retry button to the list reset', () => {
    const reset = vi.fn()
    renderDivideBody(makeList<Probe>({ error: new Error('boom'), reset }))
    expect(reset).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(reset).toHaveBeenCalledTimes(1)
  })

  it('renders the failed state as a tbody row spanning the columns in the table container', () => {
    const { container } = renderTableBody(makeList<Probe>({ error: new Error('boom') }), null)
    const cell = container.querySelector('tbody tr td')
    expect(cell).toBeTruthy()
    expect(cell!.getAttribute('colspan')).toBe('4')
    expect(cell!.contains(screen.getByText('加载文章失败'))).toBe(true)
    expect(container.querySelector('tfoot')).toBeNull()
  })
})

describe('contract: AdminInfiniteListBody table container', () => {
  it('wraps the skeleton rows in the table body while loading', () => {
    const { container } = renderTableBody(makeList<Probe>({ isLoading: true }), <tr data-testid="probe-skeleton-row" />)
    expect(container.querySelector('tbody')).toBeTruthy()
    expect(container.querySelector('tbody [data-testid="probe-skeleton-row"]')).toBeTruthy()
    expect(container.querySelector('tfoot')).toBeNull()
  })

  it('renders the empty state as a tbody row spanning the columns', () => {
    const { container } = renderTableBody(makeList<Probe>(), null)
    const cell = container.querySelector('tbody tr td')
    expect(cell).toBeTruthy()
    expect(cell!.getAttribute('colspan')).toBe('4')
    expect(cell!.contains(screen.getByText('暂无文章'))).toBe(true)
    expect(container.querySelector('tfoot')).toBeNull()
  })

  it('renders data rows in the body and the footer inside a plain tfoot row', () => {
    const { container } = renderTableBody(makeList<Probe>({ rows: ROWS, hasNextPage: false }), null)
    expect(container.querySelector('tbody [data-testid="probe-row-a"]')).toBeTruthy()
    const footerCell = container.querySelector('tfoot tr td')
    expect(footerCell).toBeTruthy()
    expect(footerCell!.getAttribute('colspan')).toBe('4')
    expect(footerCell!.textContent).toContain('已加载全部文章')
    expect(container.querySelector('tfoot [data-slot="table-row"]')).toBeNull()
  })

  it('renders no tfoot at all while more pages remain', () => {
    const { container } = renderTableBody(makeList<Probe>({ rows: ROWS, hasNextPage: true }), null)
    expect(container.querySelector('tbody [data-testid="probe-row-b"]')).toBeTruthy()
    expect(container.querySelector('tfoot')).toBeNull()
  })

  it('keeps the fetching indicator out of the hover-highlighted rows', () => {
    const { container } = renderTableBody(
      makeList<Probe>({ rows: ROWS, hasNextPage: true, isFetchingNextPage: true }),
      null,
    )
    const footerCell = container.querySelector('tfoot tr td')
    expect(footerCell).toBeTruthy()
    expect(footerCell!.textContent).toContain('加载中…')
  })
})

describe('contract: AdminInfiniteListBody own-rows container', () => {
  it('hands the self-rendering container the rows, the sentinel ref and null children, prerendering nothing', () => {
    const sentinelRef = vi.fn()
    let seen: AdminInfiniteListBodyRows<Probe> | null = null
    render(
      wrapWithI18n(
        <AdminInfiniteListBody
          list={makeList<Probe>({ rows: ROWS, hasNextPage: true, sentinelRef })}
          noun="admin.list.noun.posts"
          skeleton={null}
          empty={{ title: '暂无文章' }}
          container={(parts) => {
            seen = parts
            return (
              <div data-testid="probe-container">
                {parts.rows.map((row) => (
                  <div key={row.id} data-testid={`probe-row-${row.id}`}>
                    {row.name}
                  </div>
                ))}
              </div>
            )
          }}
        />,
      ),
    )
    expect(seen).not.toBeNull()
    expect(seen!.rows).toEqual(ROWS)
    expect(seen!.sentinelRef).toBe(sentinelRef)
    expect(seen!.children).toBeNull()
    const containerNode = screen.getByTestId('probe-container')
    expect(containerNode.contains(screen.getByTestId('probe-row-b'))).toBe(true)
  })

  it('hands the wrapping container the prerendered rows through children', () => {
    const sentinelRef = vi.fn()
    let seen: AdminInfiniteListBodyRows<Probe> | null = null
    render(
      wrapWithI18n(
        <AdminInfiniteListBody
          list={makeList<Probe>({ rows: ROWS, hasNextPage: false, sentinelRef })}
          noun="admin.list.noun.posts"
          skeleton={null}
          empty={{ title: '暂无文章' }}
          rowKey={(row) => row.id}
          container={(parts) => {
            seen = parts
            return <div data-testid="probe-container">{parts.children}</div>
          }}
        >
          {(row) => <div data-testid={`probe-row-${row.id}`}>{row.name}</div>}
        </AdminInfiniteListBody>,
      ),
    )
    expect(seen).not.toBeNull()
    expect(seen!.rows).toEqual(ROWS)
    expect(seen!.sentinelRef).toBe(sentinelRef)
    expect(seen!.children).not.toBeNull()
    const containerNode = screen.getByTestId('probe-container')
    expect(containerNode.contains(screen.getByTestId('probe-row-a'))).toBe(true)
    expect(containerNode.contains(screen.getByTestId('probe-row-b'))).toBe(true)
    expect(screen.getByText('已加载全部文章')).toBeTruthy()
  })

  it('renders the empty state bare and the footer after the container output', () => {
    render(
      wrapWithI18n(
        <AdminInfiniteListBody
          list={makeList<Probe>({ rows: ROWS, hasNextPage: false })}
          noun="admin.list.noun.posts"
          skeleton={null}
          empty={{ title: '暂无文章' }}
          container={(parts) => <div data-testid="probe-container">{parts.rows.length}</div>}
        />,
      ),
    )
    expect(screen.getByTestId('probe-container')).toBeTruthy()
    expect(screen.getByText('已加载全部文章')).toBeTruthy()
  })
})
