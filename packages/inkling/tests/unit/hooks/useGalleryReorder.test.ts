import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { DragDropHandleContext } from '@kobato/inkling/context/composer-handles'
import useGalleryReorder, { type GalleryImage } from '@kobato/inkling/hooks/useGalleryReorder'
import { createDragDropHandle } from '@kobato/inkling/plugins/behaviour/drag-drop-handle'
import { cardDrag, imageDrag } from '@kobato/inkling/tests/utils/draggable-fixtures'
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

const dragDropHandle = createDragDropHandle()
dragDropHandle.setState({ handler: dragDropHandler })

const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(DragDropHandleContext.Provider, { value: dragDropHandle }, children)

function createImageContainer(images: GalleryImage[]) {
  const container = document.createElement('div')
  images.forEach((image, index) => {
    const imgContainer = document.createElement('div')
    imgContainer.dataset.image = String(index)
    const img = document.createElement('img')
    img.src = image.src ?? ''
    imgContainer.append(img)
    container.append(imgContainer)
  })
  return container
}

async function renderGalleryHook(images: GalleryImage[]) {
  const updateImages = vi.fn()
  const { result } = renderHook(() => useGalleryReorder({ images, updateImages }), { wrapper })
  return { result, updateImages }
}

async function getRegisteredOptions(images: GalleryImage[] = []) {
  const { result, updateImages } = await renderGalleryHook(images)
  const container = createImageContainer(images)
  await act(async () => {
    result.current.setContainerRef(container)
  })
  const [, options] = registerContainer.mock.calls[0]
  const onDropEnd = options.lifecycle?.onDropEnd
  if (!onDropEnd) {
    throw new Error('gallery reorder must register an onDropEnd lifecycle handler')
  }
  return { options, onDropEnd, container, result, updateImages }
}

describe('useGalleryReorder', () => {
  afterAll(() => {
    dragDropHandler.destroy()
  })

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('registers a drag/drop container when a gallery element is available', async () => {
    const { result, updateImages } = await renderGalleryHook([])
    const container = document.createElement('div')

    await act(async () => {
      result.current.setContainerRef(container)
    })

    const [registeredContainer, options] = registerContainer.mock.calls[0]
    expect(registeredContainer).toBe(container)
    expect(typeof options.draggable.getDraggableInfo).toBe('function')
    expect(typeof options.droppable.onDrop).toBe('function')
    expect(typeof options.droppable.getIndicatorPosition).toBe('function')
    expect(typeof options.lifecycle?.onDropEnd).toBe('function')
    expect(updateImages).not.toHaveBeenCalled()
  })

  it('adds an external image on drop', async () => {
    const { options, updateImages } = await getRegisteredOptions([])

    const draggableInfo = imageDrag({
      element: null,
      dataset: {
        src: 'https://example.com/image.jpg',
        width: 100,
        height: 200,
      },
    })

    const result = options.droppable.onDrop(draggableInfo, null)

    expect(result).toEqual({ success: true, sourceHandled: true })
    expect(updateImages).toHaveBeenCalledWith([
      expect.objectContaining({
        src: 'https://example.com/image.jpg',
        width: 100,
        height: 200,
      }),
    ])
  })

  it('adds an external image on drop when the src contains selector-special characters', async () => {
    const src = 'https://example.com/weird"].jpg?sig=a"b'
    const { options, updateImages } = await getRegisteredOptions([])

    const element = document.createElement('div')
    const img = document.createElement('img')
    img.src = src
    element.append(img)

    const draggableInfo = imageDrag({ element, dataset: { src } })

    const result = options.droppable.onDrop(draggableInfo, null)

    expect(result).toEqual({ success: true, sourceHandled: true })
    expect(updateImages).toHaveBeenCalledWith([expect.objectContaining({ src })])
  })

  it('reorders images when dropping an internal image', async () => {
    const images: GalleryImage[] = [
      { src: 'https://example.com/one.jpg' },
      { src: 'https://example.com/two.jpg' },
      { src: 'https://example.com/three.jpg' },
    ]
    const { options, container, updateImages } = await getRegisteredOptions(images)

    const draggableElement = testFixture<HTMLElement>(container.children[0])

    const draggableInfo = imageDrag({
      element: draggableElement,
      dataset: { src: 'https://example.com/one.jpg' },
    })

    const result = options.droppable.onDrop(draggableInfo, { insertIndex: 3 })

    expect(result).toEqual({ success: true, sourceHandled: true })
    expect(updateImages).toHaveBeenCalledWith([
      { src: 'https://example.com/two.jpg' },
      { src: 'https://example.com/three.jpg' },
      { src: 'https://example.com/one.jpg' },
    ])
  })

  it('rejects an internal drop when the dragged image no longer exists', async () => {
    const { result, updateImages } = await renderGalleryHook([{ src: 'https://example.com/one.jpg' }])
    const container = createImageContainer([
      { src: 'https://example.com/one.jpg' },
      { src: 'https://example.com/two.jpg' },
    ])
    await act(async () => {
      result.current.setContainerRef(container)
    })
    const [, options] = registerContainer.mock.calls[0]

    const draggableInfo = imageDrag({
      element: testFixture<HTMLElement>(container.children[1]),
      dataset: { src: 'https://example.com/two.jpg' },
    })

    const success = options.droppable.onDrop(draggableInfo, { insertIndex: 0 })

    expect(success).toBe(false)
    expect(updateImages).not.toHaveBeenCalled()
  })

  it('skips onDropEnd after a successful internal reorder', async () => {
    const images: GalleryImage[] = [{ src: 'https://example.com/one.jpg' }, { src: 'https://example.com/two.jpg' }]
    const { options, onDropEnd, container, updateImages } = await getRegisteredOptions(images)

    const draggableElement = testFixture<HTMLElement>(container.children[0])

    const draggableInfo = imageDrag({
      element: draggableElement,
      dataset: { src: 'https://example.com/one.jpg' },
    })

    const result = options.droppable.onDrop(draggableInfo, { insertIndex: 2 })
    expect(result).toEqual({ success: true, sourceHandled: true })
    expect(updateImages).toHaveBeenCalledWith([
      { src: 'https://example.com/two.jpg' },
      { src: 'https://example.com/one.jpg' },
    ])
    onDropEnd(draggableInfo, true, true)

    expect(updateImages).toHaveBeenCalledTimes(1)
  })

  it('removes an image when it is dropped outside the gallery', async () => {
    const images: GalleryImage[] = [{ src: 'https://example.com/one.jpg' }, { src: 'https://example.com/two.jpg' }]
    const { onDropEnd, container, updateImages } = await getRegisteredOptions(images)

    const draggableInfo = imageDrag({
      element: testFixture<HTMLElement>(container.children[0]),
      dataset: { src: 'https://example.com/one.jpg' },
    })

    onDropEnd(draggableInfo, true, false)

    expect(updateImages).toHaveBeenCalledWith([{ src: 'https://example.com/two.jpg' }])
  })
  it('does not allow dropping non-image draggables', async () => {
    const { options, updateImages } = await getRegisteredOptions([])

    const draggableInfo = cardDrag({ cardName: 'file', nodeKey: 'file-key', element: null })

    const success = options.droppable.onDrop(draggableInfo, null)

    expect(success).toBe(false)
    expect(updateImages).not.toHaveBeenCalled()
  })

  it('returns draggable info for a gallery image', async () => {
    const images: GalleryImage[] = [{ src: 'https://example.com/one.jpg', fileName: 'one.jpg' }]
    const { options, container } = await getRegisteredOptions(images)

    const imgContainer = container.children[0]
    const draggableInfo = options.draggable.getDraggableInfo(testFixture<HTMLElement>(imgContainer))

    expect(draggableInfo).toMatchObject({
      type: 'image',
      dataset: { src: 'https://example.com/one.jpg', fileName: 'one.jpg' },
    })
  })

  it('returns false from getDraggableInfo when the element is not a gallery image', async () => {
    const { options } = await getRegisteredOptions([])

    const draggableInfo = options.draggable.getDraggableInfo(null)

    expect(draggableInfo).toBe(false)
  })
})
