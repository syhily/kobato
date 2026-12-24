import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { useDragDropHandle } from '../../../../src/context/DragDropHandleContext'
import { createDragDropHandle } from '../../../../src/plugins/behaviour/drag-drop-handle'

describe('createDragDropHandle', () => {
  it('starts with no container element, no handler, and not dragging', () => {
    const handle = createDragDropHandle()

    expect(handle.getState()).toEqual({ containerElement: null, handler: null, isDragging: false })
  })
})

describe('DragDropHandleContext', () => {
  it('falls back to a default handle outside any provider', () => {
    const { result } = renderHook(() => useDragDropHandle())

    expect(result.current.getState()).toEqual({ containerElement: null, handler: null, isDragging: false })
  })
})
