import type { BookmarkNodeDataset } from '@kobato/document/nodes/cards/card-commands'
import type { CardConfig } from '@kobato/document/types/host-integration-config'
import type { ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'

import { $createBookmarkNode, $isBookmarkNode } from '@kobato/document/nodes/BookmarkNode'
import { renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import trackEvent from '@kobato/inkling/utils/analytics'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { $getNodeByKey, $getRoot, $isParagraphNode, KEY_ENTER_COMMAND, type NodeKey } from 'lexical'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@kobato/inkling/utils/analytics', () => ({
  default: vi.fn(),
  setTelemetryHandler: vi.fn(),
}))

vi.mock('@kobato/inkling/components/ui/CardCaptionEditor', () => ({
  CardCaptionEditor: () => null,
}))

const IMAGE_FILE_TYPES = { image: { mimeTypes: ['image/png'] } }

const EMPTY_DOM_RECT = {
  bottom: 0,
  height: 0,
  left: 0,
  right: 0,
  top: 0,
  width: 0,
  x: 0,
  y: 0,
  toJSON: () => ({}),
}

async function mountBookmarkCard({ dataset, cardConfig }: { dataset: BookmarkNodeDataset; cardConfig?: CardConfig }) {
  const kit = await renderInComposer({ hostIntegration: { cardConfig, fileTypes: IMAGE_FILE_TYPES } })
  const nodeKey = await kit.addCard(() => $createBookmarkNode(dataset))
  return { kit, nodeKey }
}

function readAppliedBookmark(kit: ComposerKit, nodeKey: NodeKey) {
  return kit.editor.getEditorState().read(() => {
    const node = $getNodeByKey(nodeKey)
    return $isBookmarkNode(node) ? { title: node.title, url: node.url } : null
  })
}

describe('BookmarkNodeComponent', () => {
  beforeEach(() => {
    Range.prototype.getBoundingClientRect = () => EMPTY_DOM_RECT
  })

  afterEach(() => {
    Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect')
  })

  it('pastes as link when async metadata fetch fails on init', async () => {
    const fetchEmbed = vi.fn().mockRejectedValue(new Error('Network error'))
    const { kit } = await mountBookmarkCard({
      cardConfig: { fetchEmbed },
      dataset: { url: 'https://example.com' },
    })

    await waitFor(() => {
      kit.editor.getEditorState().read(() => {
        const root = $getRoot()
        const paragraph = root.getFirstChild()
        expect($isParagraphNode(paragraph)).toBe(true)
        const link = $isParagraphNode(paragraph) ? paragraph.getFirstChild() : null
        expect(link?.getType()).toBe('link')
        expect(link?.getTextContent()).toBe('https://example.com')
      })
    })
  })

  describe('action toolbar', () => {
    function getToolbars() {
      return document.body.querySelectorAll('[data-inkling-card-toolbar="bookmark"]')
    }

    async function mountToolbarCard(
      selection: { selected?: boolean; editing?: boolean } = {},
      { title = 'Example title', cardConfig = {} }: { title?: string; cardConfig?: CardConfig } = {},
    ) {
      const kit = await renderInComposer({ hostIntegration: { cardConfig, fileTypes: IMAGE_FILE_TYPES } })
      const nodeKey = await kit.addCard(() => $createBookmarkNode({ url: 'https://example.com', metadata: { title } }))
      if (selection.selected === false) {
        await kit.deselectCard(nodeKey)
      } else {
        await kit.selectCard(nodeKey, { editing: selection.editing })
      }
      return { kit, nodeKey }
    }

    it('hides the toolbar when the card is not selected', async () => {
      await mountToolbarCard({ selected: false }, { cardConfig: { createSnippet: vi.fn() } })

      expect(getToolbars()).toHaveLength(0)
    })

    it('keeps the toolbar visible while the card is editing', async () => {
      await mountToolbarCard({ selected: true, editing: true }, { cardConfig: { createSnippet: vi.fn() } })

      expect(getToolbars()).toHaveLength(1)
    })

    it('hides the toolbar until the card has a title', async () => {
      await mountToolbarCard({ selected: true }, { title: '', cardConfig: { createSnippet: vi.fn() } })

      expect(getToolbars()).toHaveLength(0)
    })

    it('hides the toolbar when createSnippet is not configured, even with a title', async () => {
      await mountToolbarCard({ selected: true })

      expect(getToolbars()).toHaveLength(0)
    })

    it('renders only the snippet item when selected with a title', async () => {
      await mountToolbarCard({ selected: true }, { cardConfig: { createSnippet: vi.fn() } })

      const toolbars = getToolbars()
      expect(toolbars).toHaveLength(1)
      const toolbar = toolbars[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(1)

      const labels = Array.from(toolbar.querySelectorAll('button')).map((button) => button.getAttribute('aria-label'))
      expect(labels).toEqual(['Save as snippet'])
      expect(toolbar.querySelectorAll('button svg')).toHaveLength(1)
      expect(screen.getByTestId('create-snippet')).toBeTruthy()
    })

    it('swaps the menu toolbar for the snippet input when the snippet item is clicked', async () => {
      await mountToolbarCard({ selected: true }, { cardConfig: { createSnippet: vi.fn() } })

      fireEvent.click(screen.getByTestId('create-snippet'))

      const toolbars = getToolbars()
      expect(toolbars).toHaveLength(1)
      expect(toolbars[0].querySelector('ul')).toBeNull()
      expect(toolbars[0].querySelector('[data-testid="snippet-name"]')).toBeTruthy()
    })
  })

  describe('url submit', () => {
    const embedResponse = {
      url: 'https://example.com/canonical',
      metadata: {
        author: 'Author',
        icon: 'https://example.com/icon.ico',
        title: 'Fetched title',
        description: 'Fetched description',
        publisher: 'Publisher',
        thumbnail: 'https://example.com/thumb.png',
      },
    }

    it('submits the typed URL as a plain string on Enter in the input', async () => {
      const fetchEmbed = vi.fn().mockResolvedValue(embedResponse)
      const { kit, nodeKey } = await mountBookmarkCard({ cardConfig: { fetchEmbed }, dataset: { url: '' } })

      fireEvent.change(screen.getByTestId('bookmark-url'), { target: { value: 'https://example.com/page' } })
      fireEvent.keyDown(screen.getByTestId('bookmark-url'), { key: 'Enter' })

      expect(fetchEmbed).toHaveBeenCalledTimes(1)
      expect(fetchEmbed).toHaveBeenCalledWith('https://example.com/page', { type: 'bookmark' })

      await waitFor(() => {
        expect(readAppliedBookmark(kit, nodeKey)).toEqual({ title: 'Fetched title', url: 'https://example.com/page' })
      })
    })

    it('keeps main-editor Enter for the selected empty bookmark instead of submitting the url input', async () => {
      const fetchEmbed = vi.fn().mockResolvedValue(embedResponse)
      const { kit } = await mountBookmarkCard({ cardConfig: { fetchEmbed }, dataset: { url: '' } })

      fireEvent.change(screen.getByTestId('bookmark-url'), { target: { value: 'https://example.com/page' } })
      kit.editor.getRootElement()?.focus()
      kit.editor.dispatchCommand(KEY_ENTER_COMMAND, new KeyboardEvent('keydown', { key: 'Enter' }))

      expect(fetchEmbed).not.toHaveBeenCalled()

      await waitFor(() => {
        expect(screen.queryByTestId('bookmark-url')).toBeNull()
      })

      kit.editor.getEditorState().read(() => {
        const root = $getRoot()
        expect(root.getChildren().map((node) => node.getType())).toEqual(['paragraph', 'paragraph'])
      })
      expect(kit.cardSelectionStore.getState()).toEqual({ isEditingCard: false, selectedCardKey: null })
    })

    it('submits a dropdown selection with its type', async () => {
      const fetchEmbed = vi.fn().mockResolvedValue(embedResponse)
      const searchLinks = vi
        .fn()
        .mockResolvedValue([{ label: 'Pages', items: [{ title: 'About us', url: 'https://example.com/about' }] }])
      await mountBookmarkCard({ cardConfig: { fetchEmbed, searchLinks }, dataset: { url: '' } })

      const input = screen.getByTestId('bookmark-url')
      input.focus()
      await waitFor(() => {
        expect(screen.getByTestId('bookmark-url-listOption')).toBeTruthy()
      })

      fireEvent.keyDown(input, { key: 'Enter' })
      await waitFor(() => {
        expect(fetchEmbed).toHaveBeenCalledWith('https://example.com/about', { type: 'bookmark' })
      })
      expect(trackEvent).toHaveBeenCalledWith('Link dropdown: Internal link chosen', {
        context: 'bookmark',
        fromLatest: true,
      })
    })
  })
})
