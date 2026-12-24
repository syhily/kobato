import type { CardConfig, FileUploader } from '@kobato/document/types/host-integration-config'

import { $createImageNode } from '@kobato/document/nodes/ImageNode'
import { renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import { getImageDimensions } from '@kobato/inkling/utils/get-image-dimensions'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@kobato/inkling/utils/get-image-dimensions', () => ({
  getImageDimensions: vi.fn(),
}))

vi.mock('@kobato/inkling/components/ui/CardCaptionEditor', () => ({
  CardCaptionEditor: () => null,
}))

interface ImageDataset {
  src?: string
  alt?: string
  href?: string
  triggerFileDialog?: boolean
  initialFile?: File
}

interface ImageMountOptions {
  dataset?: ImageDataset
  upload?: ReturnType<FileUploader['useFileUpload']>['upload']
  fileTypes?: { image?: { mimeTypes: string[] } }
  cardConfig?: CardConfig
  selected?: boolean
}

async function mountImageCard({ dataset, upload, fileTypes, cardConfig, selected = true }: ImageMountOptions = {}) {
  const kit = await renderInComposer({ hostIntegration: { upload, fileTypes, cardConfig } })
  const nodeKey = await kit.addCard(() => $createImageNode(dataset ?? { src: '/image.png' }))
  if (selected) {
    await kit.selectCard(nodeKey)
  } else {
    await kit.deselectCard(nodeKey)
  }
  return { kit, nodeKey }
}

describe('ImageNodeComponent', () => {
  let createObjectURLSpy: ReturnType<typeof vi.spyOn>
  let revokeObjectURLSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getImageDimensions).mockResolvedValue({ width: 100, height: 200 })
    createObjectURLSpy = vi.spyOn(globalThis.URL, 'createObjectURL').mockReturnValue('blob:image-preview')
    revokeObjectURLSpy = vi.spyOn(globalThis.URL, 'revokeObjectURL').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders with typed refs when fileTypes is empty', async () => {
    await mountImageCard({ dataset: { src: '/image.png' } })

    expect(screen.getByTestId('image-card-populated')).toBeTruthy()
  })

  it('renders when image mimeTypes are provided', async () => {
    await mountImageCard({
      dataset: { src: '/image.png', alt: 'Alt text' },
      fileTypes: { image: { mimeTypes: ['image/png', 'image/jpeg'] } },
    })

    expect(screen.getByTestId('image-card-populated')).toBeTruthy()
  })

  it('opens the file dialog once when triggerFileDialog is true', async () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined)

    await mountImageCard({ dataset: { src: '', triggerFileDialog: true } })

    await waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(1))
  })

  it('uploads the initial file when the card has no src', async () => {
    const upload = vi.fn(() => Promise.resolve(undefined))
    const file = new File(['image'], 'photo.png', { type: 'image/png' })

    const { nodeKey } = await mountImageCard({ dataset: { initialFile: file }, upload })

    await waitFor(() => expect(upload).toHaveBeenCalledWith([file], { resumeKey: nodeKey }))

    expect(createObjectURLSpy).toHaveBeenCalledExactlyOnceWith(file)
    expect(revokeObjectURLSpy).toHaveBeenCalledExactlyOnceWith('blob:image-preview')
  })

  it('does not upload the initial file when the card already has a src', async () => {
    const upload = vi.fn(() => Promise.resolve(undefined))
    const file = new File(['image'], 'photo.png', { type: 'image/png' })

    await mountImageCard({ dataset: { src: '/image.png', initialFile: file }, upload })

    await act(async () => undefined)
    expect(upload).not.toHaveBeenCalled()
  })

  describe('action toolbar', () => {
    function getToolbars() {
      return document.body.querySelectorAll('[data-inkling-card-toolbar="image"]')
    }

    it('hides the toolbar when the card is not selected', async () => {
      await mountImageCard({ selected: false })

      expect(getToolbars()).toHaveLength(0)
    })

    it('hides the toolbar when the card has no src', async () => {
      await mountImageCard({ dataset: { src: '' } })

      expect(getToolbars()).toHaveLength(0)
    })

    it('keeps the toolbar visible when the edit command targets the card (images have no edit mode)', async () => {
      const { kit, nodeKey } = await mountImageCard()
      await kit.selectCard(nodeKey, { editing: true })

      expect(kit.cardSelectionStore.getState()).toEqual({ isEditingCard: false, selectedCardKey: nodeKey })
      expect(getToolbars()).toHaveLength(1)
    })

    it('renders width, link, and snippet items in the menu toolbar', async () => {
      await mountImageCard({ cardConfig: { createSnippet: vi.fn() } })

      const toolbars = getToolbars()
      expect(toolbars).toHaveLength(1)
      const toolbar = toolbars[0]

      expect(toolbar.querySelectorAll('li')).toHaveLength(7)
      const labels = Array.from(toolbar.querySelectorAll('button')).map((button) => button.getAttribute('aria-label'))
      expect(labels).toEqual(['Regular width', 'Wide width', 'Full width', 'Link', 'Save as snippet'])
      expect(toolbar.querySelectorAll('button svg')).toHaveLength(5)

      const activeByLabel = Array.from(toolbar.querySelectorAll('button')).map((button) => [
        button.getAttribute('aria-label'),
        button.getAttribute('data-inkling-active'),
      ])
      expect(activeByLabel).toEqual([
        ['Regular width', 'true'],
        ['Wide width', 'false'],
        ['Full width', 'false'],
        ['Link', 'false'],
        ['Save as snippet', 'false'],
      ])
      expect(screen.getByTestId('create-snippet')).toBeTruthy()
    })

    it('marks the link item active when the image has an href', async () => {
      await mountImageCard({ dataset: { src: '/image.png', href: 'https://example.com' } })

      expect(screen.getByRole('button', { name: 'Link' }).getAttribute('data-inkling-active')).toBe('true')
    })

    it('hides the width items and their separator for gif images', async () => {
      await mountImageCard({ dataset: { src: '/image.gif' } })

      const toolbar = getToolbars()[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(1)
      const labels = Array.from(toolbar.querySelectorAll('button')).map((button) => button.getAttribute('aria-label'))
      expect(labels).toEqual(['Link'])
    })

    it('hides the snippet item and its separator when createSnippet is not configured', async () => {
      await mountImageCard()

      const toolbar = getToolbars()[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(5)
      expect(screen.queryByTestId('create-snippet')).toBeNull()
    })

    it('swaps the menu toolbar for the link input when the link item is clicked', async () => {
      await mountImageCard()

      fireEvent.click(screen.getByRole('button', { name: 'Link' }))

      const toolbars = getToolbars()
      expect(toolbars).toHaveLength(1)
      expect(toolbars[0].querySelector('ul')).toBeNull()
      expect(toolbars[0].querySelector('[data-testid="link-input"]')).toBeTruthy()
    })

    it('swaps the menu toolbar for the snippet input when the snippet item is clicked', async () => {
      await mountImageCard({ cardConfig: { createSnippet: vi.fn() } })

      fireEvent.click(screen.getByTestId('create-snippet'))

      const toolbars = getToolbars()
      expect(toolbars).toHaveLength(1)
      expect(toolbars[0].querySelector('ul')).toBeNull()
      expect(toolbars[0].querySelector('[data-testid="snippet-name"]')).toBeTruthy()
    })
  })
})
