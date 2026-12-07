import type { GalleryImage } from '@kobato/document/types/gallery'
import type { CardConfig, FileUploader } from '@kobato/document/types/host-integration-config'
import type { ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { $isGalleryNode } from '@kobato/document/nodes/base/nodes/gallery/GalleryNode'
import { type GalleryNodeInstance, GalleryNode } from '@kobato/document/nodes/GalleryNode'
import { renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import { getImageDimensions } from '@kobato/inkling/utils/get-image-dimensions'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { $getNodeByKey, type NodeKey } from 'lexical'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@kobato/inkling/utils/get-image-dimensions', () => ({
  getImageDimensions: vi.fn(),
}))

vi.mock('@kobato/inkling/components/ui/CardCaptionEditor', () => ({
  CardCaptionEditor: () => null,
}))

const IMAGE_FILE_TYPES = { image: { mimeTypes: ['image/png'] } }

const DEFAULT_GALLERY_IMAGES: GalleryImage[] = [
  { src: '/one.png', fileName: 'one.png', width: 100, height: 100 },
  { src: '/two.png', fileName: 'two.png', width: 100, height: 100 },
]

interface GalleryMountOptions {
  images?: GalleryImage[]
  upload?: ReturnType<FileUploader['useFileUpload']>['upload']
  cardConfig?: CardConfig
  selected?: boolean
}

async function mountGalleryCard({
  images = DEFAULT_GALLERY_IMAGES,
  upload,
  cardConfig,
  selected = true,
}: GalleryMountOptions = {}) {
  const kit = await renderInComposer({ hostIntegration: { upload, fileTypes: IMAGE_FILE_TYPES, cardConfig } })
  const nodeKey = await kit.addCard(() => new GalleryNode({ images }))
  if (selected) {
    await kit.selectCard(nodeKey)
  } else {
    await kit.deselectCard(nodeKey)
  }
  return { kit, nodeKey }
}

describe('GalleryNodeComponent', () => {
  let revokeObjectURLSpy: ReturnType<typeof vi.spyOn>
  let previewCount: number

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getImageDimensions).mockResolvedValue({ width: 100, height: 100 })
    previewCount = 0
    vi.spyOn(globalThis.URL, 'createObjectURL').mockImplementation(() => {
      previewCount += 1
      return `blob:gallery-preview-${previewCount}`
    })
    revokeObjectURLSpy = vi.spyOn(globalThis.URL, 'revokeObjectURL').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  function readNodeImages(kit: ComposerKit, nodeKey: NodeKey): GalleryImage[] {
    return kit.editor.getEditorState().read(() => {
      const node = unsafeCast<GalleryNodeInstance | null>($getNodeByKey(nodeKey))
      return node ? (node.images as GalleryImage[]) : []
    })
  }

  function changeFileInput(files: File[]) {
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!
    fireEvent.change(input, { target: { files } })
  }

  it('renders with the unified GalleryImage type', async () => {
    await mountGalleryCard()

    expect(screen.getAllByTestId('gallery-image')).toHaveLength(2)
  })

  it('adapts onChange to the file input', async () => {
    await mountGalleryCard()

    expect(document.querySelector('input[type="file"]')).not.toBeNull()
  })

  it('caps uploads at 9 images and shows the limit message', async () => {
    const upload = vi.fn().mockResolvedValue([])
    await mountGalleryCard({ upload })

    const files = Array.from({ length: 8 }, (_, i) => new File(['x'], `extra-${i}.png`, { type: 'image/png' }))
    changeFileInput(files)

    await waitFor(() => {
      expect(screen.getByTestId('gallery-error')).toHaveTextContent('Galleries are limited to 9 images')
    })

    expect(upload).toHaveBeenCalledTimes(1)
    expect(upload.mock.calls[0][0]).toHaveLength(7)
  })

  it('matches upload results to previews by fileName and revokes the previews on success', async () => {
    const upload = vi.fn().mockResolvedValue([
      { url: 'https://cdn.example.com/b.png', fileName: 'b.png' },
      { url: 'https://cdn.example.com/a.png', fileName: 'a.png' },
    ])
    const { kit, nodeKey } = await mountGalleryCard({ upload })

    changeFileInput([new File(['x'], 'a.png', { type: 'image/png' }), new File(['x'], 'b.png', { type: 'image/png' })])

    await waitFor(() => {
      expect(readNodeImages(kit, nodeKey)).toHaveLength(4)
    })

    const images = readNodeImages(kit, nodeKey)
    expect(images[2]).toMatchObject({ fileName: 'a.png', src: 'https://cdn.example.com/a.png' })
    expect(images[3]).toMatchObject({ fileName: 'b.png', src: 'https://cdn.example.com/b.png' })
    expect(images[2].previewSrc).toBeUndefined()
    expect(images[3].previewSrc).toBeUndefined()

    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:gallery-preview-1')
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:gallery-preview-2')
  })

  it('strips and revokes the previews, writes the cleaned images, and shows the error on upload failure', async () => {
    const upload = vi.fn().mockResolvedValue(undefined)
    const { kit, nodeKey } = await mountGalleryCard({ upload })

    changeFileInput([new File(['x'], 'a.png', { type: 'image/png' }), new File(['x'], 'b.png', { type: 'image/png' })])

    await waitFor(() => {
      expect(screen.getByTestId('gallery-error')).toHaveTextContent(
        'Something went wrong while uploading images. Please refresh the page and try again',
      )
    })

    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:gallery-preview-1')
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:gallery-preview-2')

    const images = readNodeImages(kit, nodeKey)
    expect(images).toHaveLength(4)
    expect(images[2]).toMatchObject({ fileName: 'a.png', width: 100, height: 100 })
    expect(images[2].src).toBeUndefined()
    expect(images[2].previewSrc).toBeUndefined()
    expect(images[3].fileName).toBe('b.png')
  })

  it('resyncs the rendered images when the node changes while the card stays mounted', async () => {
    const { kit, nodeKey } = await mountGalleryCard()

    expect(screen.getAllByTestId('gallery-image')).toHaveLength(2)

    await act(async () => {
      kit.editor.update(() => {
        const node = $getNodeByKey(nodeKey)
        if ($isGalleryNode(node)) {
          node.setImages([{ src: '/three.png', fileName: 'three.png', width: 100, height: 100 }])
        }
      })
    })

    expect(screen.getAllByTestId('gallery-image')).toHaveLength(1)
    expect(screen.getByTestId('gallery-image').querySelector('img')).toHaveAttribute('src', '/three.png')
  })

  it('writes back the resynced list after an external node change (no stale write-back)', async () => {
    const { kit, nodeKey } = await mountGalleryCard()

    await act(async () => {
      kit.editor.update(() => {
        const node = $getNodeByKey(nodeKey)
        if ($isGalleryNode(node)) {
          node.setImages([{ src: '/two.png', fileName: 'two.png', width: 100, height: 100 }])
        }
      })
    })
    expect(screen.getAllByTestId('gallery-image')).toHaveLength(1)

    fireEvent.click(screen.getByTestId('delete-image'))
    await act(async () => undefined)

    expect(readNodeImages(kit, nodeKey)).toHaveLength(0)
  })

  it('revokes all tracked previews on unmount', async () => {
    const upload = vi.fn(() => new Promise<undefined>(() => undefined))
    const { kit } = await mountGalleryCard({ upload })

    changeFileInput([new File(['x'], 'a.png', { type: 'image/png' }), new File(['x'], 'b.png', { type: 'image/png' })])

    await waitFor(() => {
      expect(screen.getAllByTestId('gallery-image')).toHaveLength(4)
    })
    expect(revokeObjectURLSpy).not.toHaveBeenCalled()

    kit.unmount()

    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:gallery-preview-1')
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:gallery-preview-2')
  })

  describe('action toolbar', () => {
    function getToolbars() {
      return document.body.querySelectorAll('[data-inkling-card-toolbar="gallery"]')
    }

    it('hides the toolbar when the card is not selected', async () => {
      await mountGalleryCard({ selected: false })

      expect(getToolbars()).toHaveLength(0)
    })

    it('keeps the toolbar visible when the edit command targets the card (galleries have no edit mode)', async () => {
      const { kit, nodeKey } = await mountGalleryCard({ cardConfig: { createSnippet: vi.fn() } })
      await kit.selectCard(nodeKey, { editing: true })

      expect(kit.cardSelectionStore.getState()).toEqual({ isEditingCard: false, selectedCardKey: nodeKey })
      expect(getToolbars()).toHaveLength(1)
    })

    it('hides the toolbar when the gallery has no images', async () => {
      await mountGalleryCard({ images: [] })

      expect(getToolbars()).toHaveLength(0)
    })

    it('hides the toolbar while files are dragged over the card', async () => {
      await mountGalleryCard()

      expect(getToolbars()).toHaveLength(1)

      fireEvent.dragEnter(screen.getByTestId('gallery-container'))
      expect(getToolbars()).toHaveLength(0)

      fireEvent.dragLeave(screen.getByTestId('gallery-container'))
      expect(getToolbars()).toHaveLength(1)
    })

    it('renders add-images, separator, and snippet items when selected', async () => {
      await mountGalleryCard({ cardConfig: { createSnippet: vi.fn() } })

      const toolbars = getToolbars()
      expect(toolbars).toHaveLength(1)
      const toolbar = toolbars[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(3)

      const labels = Array.from(toolbar.querySelectorAll('button')).map((button) => button.getAttribute('aria-label'))
      expect(labels).toEqual(['Add images', 'Save as snippet'])
      expect(toolbar.querySelectorAll('button svg')).toHaveLength(2)
      expect(screen.getByTestId('add-gallery-image')).toBeTruthy()
      expect(screen.getByTestId('create-snippet')).toBeTruthy()
    })

    it('hides the snippet item and its separator when createSnippet is not configured', async () => {
      await mountGalleryCard()

      const toolbar = getToolbars()[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(1)
      expect(screen.getByTestId('add-gallery-image')).toBeTruthy()
      expect(screen.queryByTestId('create-snippet')).toBeNull()
    })

    it('clicks the hidden file input when the add-images item is clicked', async () => {
      await mountGalleryCard()

      const input = document.querySelector<HTMLInputElement>('input[type="file"]')!
      const clickSpy = vi.spyOn(input, 'click')
      fireEvent.click(screen.getByTestId('add-gallery-image'))

      expect(clickSpy).toHaveBeenCalledTimes(1)
    })

    it('opens the snippet input when the snippet item is clicked', async () => {
      await mountGalleryCard({ cardConfig: { createSnippet: vi.fn() } })

      fireEvent.click(screen.getByTestId('create-snippet'))

      const toolbars = getToolbars()
      expect(toolbars).toHaveLength(1)
      expect(toolbars[0].querySelector('ul')).toBeNull()
      expect(toolbars[0].querySelector('[data-testid="snippet-name"]')).toBeTruthy()
    })
  })
})
