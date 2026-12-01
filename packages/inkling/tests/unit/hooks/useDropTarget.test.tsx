import type { ContainerDragHandlers, DraggableInfo } from '@kobato/inkling/utils/draggable/DragDropContainer'

import { DragDropHandleContext } from '@kobato/inkling/context/DragDropHandleContext'
import useDropTarget from '@kobato/inkling/hooks/useDropTarget'
import { createDragDropHandle } from '@kobato/inkling/plugins/behaviour/drag-drop-handle'
import { cardDrag } from '@kobato/inkling/tests/utils/draggable-fixtures'
import { DragDropHandler } from '@kobato/inkling/utils/draggable/DragDropHandler'
import { act, renderHook } from '@testing-library/react'
import { type ReactNode, createElement } from 'react'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const mockContainer = {
  enableDrag: vi.fn(),
  disableDrag: vi.fn(),
  refresh: vi.fn(),
  destroy: vi.fn(),
}

const dragDropHandler = new DragDropHandler()
const registerContainer = vi.spyOn(dragDropHandler, 'registerContainer').mockReturnValue(mockContainer)

afterAll(() => {
  dragDropHandler.destroy()
})

function makeWrapper(withHandler: boolean) {
  const dragDropHandle = createDragDropHandle()
  if (withHandler) {
    dragDropHandle.setState({ handler: dragDropHandler })
  }
  return ({ children }: { children: ReactNode }) =>
    createElement(DragDropHandleContext.Provider, { value: dragDropHandle }, children)
}

const stableCanDrop = () => true

function renderDropTarget({
  withHandler = true,
  canDrop = stableCanDrop,
  adjustEnableOnDragStart,
}: {
  withHandler?: boolean
  canDrop?: (draggableInfo: DraggableInfo) => boolean
  adjustEnableOnDragStart?: (draggableInfo: DraggableInfo) => boolean | undefined
} = {}) {
  return renderHook(
    ({ enabled }) =>
      useDropTarget({
        enabled,
        canDrop,
        adjustEnableOnDragStart,
        draggableSelector: '[data-draggable]',
        droppableSelector: '[data-droppable]',
      }),
    { wrapper: makeWrapper(withHandler), initialProps: { enabled: true } },
  )
}

function registeredHandlers(): ContainerDragHandlers {
  const call = registerContainer.mock.calls.at(-1)
  if (!call) {
    throw new Error('expected the container to be registered')
  }
  return call[1] as ContainerDragHandlers
}

const draggableInfo = cardDrag({ cardName: 'image', nodeKey: 'image-key' })

describe('useDropTarget', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('never calls registerContainer when the handle has no handler', async () => {
    const { result } = renderDropTarget({ withHandler: false })
    await act(async () => {
      result.current.setRef(document.createElement('div'))
    })

    expect(registerContainer).not.toHaveBeenCalled()
  })

  it('registers a drag/drop container with the named callbacks when a handler is available', async () => {
    const { result } = renderDropTarget()
    const element = document.createElement('div')

    await act(async () => {
      result.current.setRef(element)
    })

    const [registeredElement, options] = registerContainer.mock.calls.at(-1)!
    expect(registeredElement).toBe(element)
    expect(options.draggable).toMatchObject({
      draggableSelector: '[data-draggable]',
      isDragEnabled: true,
    })
    expect(typeof options.draggable.getDraggableInfo).toBe('function')
    expect(options.droppable).toMatchObject({
      droppableSelector: '[data-droppable]',
    })
    expect(typeof options.droppable.getIndicatorPosition).toBe('function')
    expect(typeof options.droppable.onDrop).toBe('function')
    expect(typeof options.droppable.onDragEnterContainer).toBe('function')
    expect(typeof options.droppable.onDragLeaveContainer).toBe('function')
    expect(typeof options.lifecycle?.onDragStart).toBe('function')
    expect(typeof options.lifecycle?.onDragEnd).toBe('function')
    expect(typeof options.lifecycle?.onDropEnd).toBe('function')
  })

  it('calls enableDrag/disableDrag on the registered container as enabled toggles', async () => {
    const { result, rerender } = renderDropTarget()

    await act(async () => {
      result.current.setRef(document.createElement('div'))
    })

    rerender({ enabled: false })
    expect(mockContainer.disableDrag).toHaveBeenCalledTimes(1)
    expect(mockContainer.enableDrag).not.toHaveBeenCalled()

    rerender({ enabled: true })
    expect(mockContainer.enableDrag).toHaveBeenCalledTimes(1)
    expect(mockContainer.disableDrag).toHaveBeenCalledTimes(1)

    expect(registerContainer).toHaveBeenCalledTimes(1)
    expect(mockContainer.destroy).not.toHaveBeenCalled()
  })

  it('registers when the handler arrives after the hook mounted', async () => {
    const dragDropHandle = createDragDropHandle()
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(DragDropHandleContext.Provider, { value: dragDropHandle }, children)
    const { result } = renderHook(
      () =>
        useDropTarget({
          enabled: true,
          canDrop: stableCanDrop,
          draggableSelector: '[data-draggable]',
          droppableSelector: '[data-droppable]',
        }),
      { wrapper },
    )

    await act(async () => {
      result.current.setRef(document.createElement('div'))
    })
    expect(registerContainer).not.toHaveBeenCalled()

    await act(async () => {
      dragDropHandle.setState({ handler: dragDropHandler })
    })

    expect(registerContainer).toHaveBeenCalledTimes(1)
  })

  it('lights the hover flag when the hover policy accepts the entering drag', async () => {
    const { result } = renderDropTarget({ canDrop: () => true })
    await act(async () => {
      result.current.setRef(document.createElement('div'))
    })

    const handlers = registeredHandlers()
    await act(async () => {
      handlers.droppable.onDragEnterContainer?.(draggableInfo)
    })
    expect(result.current.isDraggedOver).toBe(true)

    await act(async () => {
      handlers.droppable.onDragLeaveContainer?.(draggableInfo)
    })
    expect(result.current.isDraggedOver).toBe(false)
  })

  it('does not light the hover flag when the hover policy rejects the drag', async () => {
    const { result } = renderDropTarget({ canDrop: () => false })
    await act(async () => {
      result.current.setRef(document.createElement('div'))
    })

    await act(async () => {
      registeredHandlers().droppable.onDragEnterContainer?.(draggableInfo)
    })
    expect(result.current.isDraggedOver).toBe(false)
  })

  it('clears the hover flag on drag end', async () => {
    const { result } = renderDropTarget()
    await act(async () => {
      result.current.setRef(document.createElement('div'))
    })

    const handlers = registeredHandlers()
    await act(async () => {
      handlers.droppable.onDragEnterContainer?.(draggableInfo)
    })
    expect(result.current.isDraggedOver).toBe(true)

    await act(async () => {
      handlers.lifecycle?.onDragEnd?.()
    })
    expect(result.current.isDraggedOver).toBe(false)
  })

  it('enables or disables drag at drag start following the hover policy by default', async () => {
    const { result, rerender } = renderHook(
      ({ canDrop }) =>
        useDropTarget({
          enabled: true,
          canDrop,
          draggableSelector: '[data-draggable]',
          droppableSelector: '[data-droppable]',
        }),
      { wrapper: makeWrapper(true), initialProps: { canDrop: () => true } },
    )
    await act(async () => {
      result.current.setRef(document.createElement('div'))
    })

    await act(async () => {
      registeredHandlers().lifecycle?.onDragStart?.(draggableInfo)
    })
    expect(mockContainer.enableDrag).toHaveBeenCalledTimes(1)

    rerender({ canDrop: () => false })
    await act(async () => {
      registeredHandlers().lifecycle?.onDragStart?.(draggableInfo)
    })
    expect(mockContainer.disableDrag).toHaveBeenCalledTimes(1)
  })

  it('leaves enablement untouched when the start policy returns undefined', async () => {
    const { result } = renderDropTarget({
      canDrop: () => true,
      adjustEnableOnDragStart: () => undefined,
    })
    await act(async () => {
      result.current.setRef(document.createElement('div'))
    })

    await act(async () => {
      registeredHandlers().lifecycle?.onDragStart?.(draggableInfo)
    })
    expect(mockContainer.enableDrag).not.toHaveBeenCalled()
    expect(mockContainer.disableDrag).not.toHaveBeenCalled()
  })
})
