// @vitest-environment happy-dom

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { AdminListPage } from '@/ui/design/components/list/AdminListPage'

const ACTION_ROW_SELECTOR = 'div.flex.flex-wrap.gap-2'

function probeBar() {
  return <span data-testid="probe-bar">bar</span>
}

function probeChild() {
  return (
    <button type="button" data-testid="probe-child">
      child
    </button>
  )
}

describe('AdminListPage.Header — filter bar placement', () => {
  it('renders the collapsed filter bar inside the header action row, before the children', () => {
    render(
      <AdminListPage>
        <AdminListPage.Header title="标题" filters={{ bar: probeBar(), expanded: false }}>
          {probeChild()}
        </AdminListPage.Header>
      </AdminListPage>,
    )
    const header = screen.getByRole('banner')
    const actionRow = header.querySelector(ACTION_ROW_SELECTOR)
    expect(actionRow).not.toBeNull()
    const bar = screen.getByTestId('probe-bar')
    const child = screen.getByTestId('probe-child')
    expect(actionRow!.firstElementChild).toBe(bar)
    expect(actionRow!.children[1]).toBe(child)
    expect(header.contains(child)).toBe(true)
  })

  it('renders the expanded filter bar as the next sibling after the header, with the children kept inside', () => {
    render(
      <AdminListPage>
        <AdminListPage.Header title="标题" filters={{ bar: probeBar(), expanded: true }}>
          {probeChild()}
        </AdminListPage.Header>
      </AdminListPage>,
    )
    const header = screen.getByRole('banner')
    const bar = screen.getByTestId('probe-bar')
    const child = screen.getByTestId('probe-child')
    expect(header.nextElementSibling).toBe(bar)
    expect(header.contains(bar)).toBe(false)
    expect(header.querySelector(ACTION_ROW_SELECTOR)!.contains(child)).toBe(true)
  })

  it('renders the children without a filter bar when no filters are given', () => {
    render(
      <AdminListPage>
        <AdminListPage.Header title="标题">{probeChild()}</AdminListPage.Header>
      </AdminListPage>,
    )
    const header = screen.getByRole('banner')
    const child = screen.getByTestId('probe-child')
    expect(header.querySelector(ACTION_ROW_SELECTOR)!.contains(child)).toBe(true)
    expect(header.querySelector('span[data-testid="probe-bar"]')).toBeNull()
    expect(header.nextElementSibling).toBeNull()
  })
})
