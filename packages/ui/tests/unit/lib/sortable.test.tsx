// @vitest-environment happy-dom

import { DndContext } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { resolveSortableMove, SortableDragHandle, sortableIndexOf, useSortableRow } from '@kobato/ui/lib/sortable'
import { wrapWithI18n } from '@kobato/ui/tests/utils/i18n-render'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

describe('resolveSortableMove', () => {
  const rows = [{ clientId: 'a' }, { clientId: 'b' }, { clientId: 'c' }]
  const getId = (row: { clientId: string }) => row.clientId

  it('resolves a downward move by client id', () => {
    expect(resolveSortableMove('a', 'c', rows, getId)).toEqual({ from: 0, to: 2 })
  })

  it('resolves an upward move by client id', () => {
    expect(resolveSortableMove('c', 'a', rows, getId)).toEqual({ from: 2, to: 0 })
  })

  it('returns null when the drag ends outside any row', () => {
    expect(resolveSortableMove('a', undefined, rows, getId)).toBeNull()
  })

  it('returns null when the row is dropped onto itself', () => {
    expect(resolveSortableMove('b', 'b', rows, getId)).toBeNull()
  })

  it('returns null when the dragged id is not a row of the list', () => {
    expect(resolveSortableMove('missing', 'b', rows, getId)).toBeNull()
  })

  it('returns null when the drop target is not a row of the list', () => {
    expect(resolveSortableMove('a', 'missing', rows, getId)).toBeNull()
  })
})

describe('sortableIndexOf', () => {
  it('reads the runtime sortable.index field', () => {
    expect(sortableIndexOf({ sortable: { index: 3 } })).toBe(3)
  })

  it('returns undefined when the field is absent or not a number', () => {
    expect(sortableIndexOf({})).toBeUndefined()
    expect(sortableIndexOf({ sortable: {} })).toBeUndefined()
    expect(sortableIndexOf({ sortable: { index: '3' } })).toBeUndefined()
  })
})

function ProbeRow({ id, disabled }: { id: string; disabled?: boolean }) {
  const { setNodeRef, motion, motionProps, dragHandleProps } = useSortableRow({ id, disabled })
  const style: { [key: `--${string}`]: string | undefined } = {
    '--sortable-transform': motion.transform,
    '--sortable-transition': motion.transition,
  }
  return (
    <div ref={setNodeRef} {...motionProps} style={style}>
      <SortableDragHandle {...dragHandleProps} />
    </div>
  )
}

describe('sortable row chrome', () => {
  it('renders the grip handle with the described-by strip applied', () => {
    render(
      wrapWithI18n(
        <DndContext>
          <SortableContext items={['a', 'b']} strategy={verticalListSortingStrategy}>
            <ProbeRow id="a" />
            <ProbeRow id="b" />
          </SortableContext>
        </DndContext>,
      ),
    )
    const handles = screen.getAllByRole('button', { name: '拖拽排序' })
    expect(handles).toHaveLength(2)
    for (const handle of handles) {
      expect(handle).not.toHaveAttribute('aria-describedby')
      expect(handle).toHaveAttribute('aria-roledescription', 'sortable')
    }
  })

  it('forwards the disabled option to useSortable', () => {
    render(
      wrapWithI18n(
        <DndContext>
          <SortableContext items={['a', 'b']} strategy={verticalListSortingStrategy}>
            <ProbeRow id="a" disabled />
            <ProbeRow id="b" />
          </SortableContext>
        </DndContext>,
      ),
    )
    const [disabledHandle, enabledHandle] = screen.getAllByRole('button', { name: '拖拽排序' })
    expect(disabledHandle).toHaveAttribute('aria-disabled', 'true')
    expect(enabledHandle).toHaveAttribute('aria-disabled', 'false')
  })
})
