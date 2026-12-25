import type { CardConfig, FileUploader } from '@kobato/document/types/host-integration-config'
import type { ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { type FileNodeInstance, $createFileNode } from '@kobato/document/nodes/FileNode'
import { EDIT_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { $getNodeByKey, type NodeKey } from 'lexical'
import { afterEach, describe, expect, it, vi } from 'vitest'

interface FileDataset {
  src?: string
  triggerFileDialog?: boolean
  initialFile?: File
  fileTitle?: string
  fileName?: string
  fileSize?: number
}

interface FileMountOptions {
  dataset?: FileDataset
  upload?: ReturnType<FileUploader['useFileUpload']>['upload']
  cardConfig?: CardConfig
  selected?: boolean
}

const FILE_FILE_TYPES = { file: { mimeTypes: ['application/pdf'] } }

const POPULATED_DATASET: FileDataset = {
  fileTitle: 'Report',
  fileName: 'report.pdf',
  fileSize: 12288,
  src: '/report.pdf',
}

async function mountFileCard({ dataset = {}, upload, cardConfig, selected = true }: FileMountOptions = {}) {
  const kit = await renderInComposer({ hostIntegration: { upload, fileTypes: FILE_FILE_TYPES, cardConfig } })
  const nodeKey = await kit.addCard(() => $createFileNode(dataset))
  if (selected) {
    await kit.selectCard(nodeKey)
  } else {
    await kit.deselectCard(nodeKey)
  }
  return { kit, nodeKey }
}

function readTriggerFileDialog(kit: ComposerKit, nodeKey: NodeKey) {
  return kit.editor.getEditorState().read(() => {
    const node = testFixture<FileNodeInstance | null>($getNodeByKey(nodeKey))
    return node?.__triggerFileDialog
  })
}

describe('FileNodeComponent', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders the empty card when no file is set', async () => {
    await mountFileCard()

    expect(screen.getByTestId('media-placeholder')).toBeTruthy()
  })

  it('opens the file dialog once when triggerFileDialog is true', async () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined)
    const { kit, nodeKey } = await mountFileCard({ dataset: { triggerFileDialog: true } })

    await waitFor(() => {
      expect(clickSpy).toHaveBeenCalledTimes(1)
    })

    await waitFor(() => {
      expect(readTriggerFileDialog(kit, nodeKey)).toBe(false)
    })
  })

  it('uploads the initial file when the card has no src', async () => {
    const upload = vi.fn(() => Promise.resolve(undefined))
    const file = new File(['file-body'], 'report.pdf', { type: 'application/pdf' })

    const { nodeKey } = await mountFileCard({ dataset: { initialFile: file }, upload })

    await waitFor(() => {
      expect(upload).toHaveBeenCalledWith([file], { resumeKey: nodeKey })
    })
  })

  it('does not upload the initial file when the card already has a src', async () => {
    const upload = vi.fn(() => Promise.resolve(undefined))
    const file = new File(['file-body'], 'report.pdf', { type: 'application/pdf' })

    await mountFileCard({ dataset: { src: '/existing.pdf', initialFile: file }, upload })

    await act(async () => undefined)
    expect(upload).not.toHaveBeenCalled()
  })

  describe('action toolbar', () => {
    function getToolbars() {
      return document.body.querySelectorAll('[data-inkling-card-toolbar="file-upload"]')
    }

    it('hides the toolbar when the card is not selected', async () => {
      await mountFileCard({ dataset: POPULATED_DATASET, selected: false })

      expect(getToolbars()).toHaveLength(0)
    })

    it('hides the toolbar while the card is editing', async () => {
      const { kit, nodeKey } = await mountFileCard({ dataset: POPULATED_DATASET })
      await kit.selectCard(nodeKey, { editing: true })

      expect(getToolbars()).toHaveLength(0)
    })

    it('hides the toolbar until the card is populated', async () => {
      await mountFileCard({ dataset: { src: '/report.pdf' } })

      expect(getToolbars()).toHaveLength(0)
    })

    it('renders edit, separator, and snippet items when selected and populated', async () => {
      await mountFileCard({ dataset: POPULATED_DATASET, cardConfig: { createSnippet: vi.fn() } })

      const toolbars = getToolbars()
      expect(toolbars).toHaveLength(1)
      const toolbar = toolbars[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(3)

      const labels = Array.from(toolbar.querySelectorAll('button')).map((button) => button.getAttribute('aria-label'))
      expect(labels).toEqual(['Edit', 'Save as snippet'])
      expect(toolbar.querySelectorAll('button svg')).toHaveLength(2)
      expect(screen.getByTestId('edit-file-upload-card')).toBeTruthy()
    })

    it('hides the snippet item and its separator when createSnippet is not configured', async () => {
      await mountFileCard({ dataset: POPULATED_DATASET })

      const toolbar = getToolbars()[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(1)
      expect(screen.queryByRole('button', { name: 'Save as snippet' })).toBeNull()
      expect(screen.queryByTestId('create-snippet')).toBeNull()
    })

    it('dispatches EDIT_CARD_COMMAND for the card when the edit item is clicked', async () => {
      const { kit, nodeKey } = await mountFileCard({ dataset: POPULATED_DATASET })
      const dispatchSpy = vi.spyOn(kit.editor, 'dispatchCommand')

      fireEvent.click(screen.getByTestId('edit-file-upload-card'))

      expect(dispatchSpy).toHaveBeenCalledWith(EDIT_CARD_COMMAND, { cardKey: nodeKey })
    })

    it('swaps the menu toolbar for the snippet input when the snippet item is clicked', async () => {
      await mountFileCard({ dataset: POPULATED_DATASET, cardConfig: { createSnippet: vi.fn() } })

      fireEvent.click(screen.getByTestId('create-snippet'))

      const toolbars = getToolbars()
      expect(toolbars).toHaveLength(1)
      expect(toolbars[0].querySelector('ul')).toBeNull()
      expect(toolbars[0].querySelector('[data-testid="snippet-name"]')).toBeTruthy()
    })
  })
})
