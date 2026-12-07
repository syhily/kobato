// @vitest-environment happy-dom

import type { FragmentInstance, RefCallback } from 'react'

import { useInfiniteScrollSentinel } from '@kobato/sdk/document/use-infinite-scroll-sentinel'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AdminInfiniteRows } from '@/ui/design/components/list/AdminInfiniteRows'

interface TestRow {
  id: string
  name: string
}

const rows: TestRow[] = [
  { id: 'a', name: 'Alpha' },
  { id: 'b', name: 'Beta' },
  { id: 'c', name: 'Gamma' },
]

const noopSentinelRef = () => undefined

class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = []

  readonly callback: IntersectionObserverCallback
  readonly options: IntersectionObserverInit
  readonly observed = new Set<Element>()
  disconnected = false

  constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit = {}) {
    this.callback = callback
    this.options = options
    FakeIntersectionObserver.instances.push(this)
  }

  observe(el: Element) {
    this.observed.add(el)
  }

  unobserve(el: Element) {
    this.observed.delete(el)
  }

  disconnect() {
    this.disconnected = true
    this.observed.clear()
  }

  takeRecords(): IntersectionObserverEntry[] {
    return []
  }
}

function rowList() {
  return screen.getByTestId('list')
}

function rowOrder(): Array<string | null> {
  return Array.from(rowList().children).map((child) => child.getAttribute('data-testid'))
}

function Row({ id, name }: TestRow) {
  return (
    <li data-testid={`row-${id}`} className="h-10">
      {name}
    </li>
  )
}

function SentinelHarness({ hasNextPage }: { hasNextPage: boolean }) {
  const sentinelRef = useInfiniteScrollSentinel({
    hasNextPage,
    isFetchingNextPage: false,
    fetchNextPage: () => undefined,
    tailKey: rows.length,
  })
  return (
    <ul data-testid="list">
      <AdminInfiniteRows rows={rows} sentinelRef={sentinelRef} rowKey={(row) => row.id}>
        {(row) => <Row {...row} />}
      </AdminInfiniteRows>
    </ul>
  )
}

describe('AdminInfiniteRows', () => {
  beforeEach(() => {
    FakeIntersectionObserver.instances = []
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('renders one row per row, in order, directly inside the caller container', () => {
    render(
      <ul data-testid="list">
        <AdminInfiniteRows rows={rows} sentinelRef={noopSentinelRef} rowKey={(row) => row.id}>
          {(row) => <Row {...row} />}
        </AdminInfiniteRows>
      </ul>,
    )
    expect(rowOrder()).toEqual(['row-a', 'row-b', 'row-c'])
    expect(rowList().children).toHaveLength(3)
    expect(rowList().textContent).toBe('AlphaBetaGamma')
  })

  it('keys each fragment through rowKey so a re-ordered row keeps its DOM node', () => {
    const rowKey = vi.fn((row: TestRow) => row.id)
    const rowsReversed: TestRow[] = [rows[2]!, rows[1]!, rows[0]!]
    const view = render(
      <ul data-testid="list">
        <AdminInfiniteRows rows={rows} sentinelRef={noopSentinelRef} rowKey={rowKey}>
          {(row) => <Row {...row} />}
        </AdminInfiniteRows>
      </ul>,
    )
    expect(rowKey).toHaveBeenCalledWith(rows[0]!)
    expect(rowKey).toHaveBeenCalledWith(rows[1]!)
    expect(rowKey).toHaveBeenCalledWith(rows[2]!)
    const alpha = screen.getByTestId('row-a')

    view.rerender(
      <ul data-testid="list">
        <AdminInfiniteRows rows={rowsReversed} sentinelRef={noopSentinelRef} rowKey={rowKey}>
          {(row) => <Row {...row} />}
        </AdminInfiniteRows>
      </ul>,
    )
    expect(rowOrder()).toEqual(['row-c', 'row-b', 'row-a'])
    expect(screen.getByTestId('row-a')).toBe(alpha)
  })

  it('attaches the sentinel ref once, to the last row only', () => {
    const instances: Array<FragmentInstance | null> = []
    const sentinelRef: RefCallback<FragmentInstance> = (instance) => {
      instances.push(instance)
    }
    render(
      <ul data-testid="list">
        <AdminInfiniteRows rows={rows} sentinelRef={sentinelRef} rowKey={(row) => row.id}>
          {(row) => <Row {...row} />}
        </AdminInfiniteRows>
      </ul>,
    )
    expect(instances).toHaveLength(1)
    expect(instances[0]).not.toBeNull()

    instances[0]!.observeUsing(new IntersectionObserver(() => undefined))
    const observer = FakeIntersectionObserver.instances[0]!
    expect(observer.observed.has(screen.getByTestId('row-c'))).toBe(true)
    expect(observer.observed.has(screen.getByTestId('row-a'))).toBe(false)
    expect(observer.observed.has(screen.getByTestId('row-b'))).toBe(false)
  })

  it('lets the scroll sentinel observe exactly the last row through the hook ref', () => {
    render(<SentinelHarness hasNextPage={true} />)
    expect(FakeIntersectionObserver.instances).toHaveLength(1)
    const observer = FakeIntersectionObserver.instances[0]!
    expect(observer.observed).toHaveLength(1)
    expect(observer.observed.has(screen.getByTestId('row-c'))).toBe(true)
  })

  it('moves the sentinel to the new last row when a page is appended', () => {
    const instances: Array<FragmentInstance | null> = []
    const sentinelRef: RefCallback<FragmentInstance> = (instance) => {
      instances.push(instance)
    }
    const appendedRows: TestRow[] = [...rows, { id: 'd', name: 'Delta' }, { id: 'e', name: 'Epsilon' }]
    const view = render(
      <ul data-testid="list">
        <AdminInfiniteRows rows={rows} sentinelRef={sentinelRef} rowKey={(row) => row.id}>
          {(row) => <Row {...row} />}
        </AdminInfiniteRows>
      </ul>,
    )
    const alpha = screen.getByTestId('row-a')

    instances[0]!.observeUsing(new IntersectionObserver(() => undefined))
    const initialObserver = FakeIntersectionObserver.instances[0]!
    expect(initialObserver.observed.has(screen.getByTestId('row-c'))).toBe(true)

    view.rerender(
      <ul data-testid="list">
        <AdminInfiniteRows rows={appendedRows} sentinelRef={sentinelRef} rowKey={(row) => row.id}>
          {(row) => <Row {...row} />}
        </AdminInfiniteRows>
      </ul>,
    )

    expect(instances).toContain(null)
    const finalInstance = instances[instances.length - 1]
    expect(finalInstance).not.toBeNull()

    finalInstance!.observeUsing(new IntersectionObserver(() => undefined))
    const appendedObserver = FakeIntersectionObserver.instances[1]!
    expect(appendedObserver.observed.has(screen.getByTestId('row-e'))).toBe(true)
    expect(appendedObserver.observed.has(screen.getByTestId('row-c'))).toBe(false)
    expect(screen.getByTestId('row-a')).toBe(alpha)
  })

  it('renders nothing and attaches no ref for an empty row list', () => {
    const emptyRows: TestRow[] = []
    const sentinelRef = vi.fn<RefCallback<FragmentInstance>>()
    render(
      <ul data-testid="list">
        <AdminInfiniteRows rows={emptyRows} sentinelRef={sentinelRef} rowKey={(row) => row.id}>
          {(row) => <Row {...row} />}
        </AdminInfiniteRows>
      </ul>,
    )
    expect(rowList().children).toHaveLength(0)
    expect(sentinelRef).not.toHaveBeenCalled()
    expect(FakeIntersectionObserver.instances).toHaveLength(0)
  })
})
