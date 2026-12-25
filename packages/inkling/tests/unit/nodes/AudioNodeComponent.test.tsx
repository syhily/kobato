import type { CardConfig, FileUploader } from '@kobato/document/types/host-integration-config'
import type { ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { type AudioNodeInstance, $createAudioNode } from '@kobato/document/nodes/AudioNode'
import { EDIT_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { $getNodeByKey, type NodeKey } from 'lexical'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface AudioDataset {
  src?: string
  title?: string
  duration?: number
  triggerFileDialog?: boolean
  initialFile?: File
}

interface AudioMountOptions {
  dataset?: AudioDataset
  upload?: ReturnType<FileUploader['useFileUpload']>['upload']
  isLoading?: boolean
  cardConfig?: CardConfig
  selected?: boolean
}

const AUDIO_FILE_TYPES = { audio: { mimeTypes: ['audio/mpeg'] }, image: { mimeTypes: ['image/png'] } }

const POPULATED_DATASET: AudioDataset = { src: '/audio.mp3', title: 'Episode 1', duration: 125 }

async function mountAudioCard({
  dataset = {},
  upload,
  isLoading,
  cardConfig,
  selected = true,
}: AudioMountOptions = {}) {
  const kit = await renderInComposer({
    hostIntegration: { upload, isLoading, fileTypes: AUDIO_FILE_TYPES, cardConfig },
  })
  const nodeKey = await kit.addCard(() => $createAudioNode(dataset))
  if (selected) {
    await kit.selectCard(nodeKey)
  } else {
    await kit.deselectCard(nodeKey)
  }
  return { kit, nodeKey }
}

function readTriggerFileDialog(kit: ComposerKit, nodeKey: NodeKey) {
  return kit.editor.getEditorState().read(() => {
    const node = testFixture<AudioNodeInstance | null>($getNodeByKey(nodeKey))
    return node?.__triggerFileDialog
  })
}

describe('AudioNodeComponent', () => {
  let createObjectURLSpy: ReturnType<typeof vi.spyOn>
  let revokeObjectURLSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.clearAllMocks()
    createObjectURLSpy = vi.spyOn(globalThis.URL, 'createObjectURL').mockReturnValue('blob:audio-preview')
    revokeObjectURLSpy = vi.spyOn(globalThis.URL, 'revokeObjectURL').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders with typed audio card props', async () => {
    await mountAudioCard({ dataset: POPULATED_DATASET })

    expect(screen.getByTestId('audio-card-populated')).toBeTruthy()
    expect(testFixture<HTMLInputElement>(screen.getByTestId('audio-title')).value).toBe('Episode 1')
  })

  it('opens the file dialog once when triggerFileDialog is true', async () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined)
    const { kit, nodeKey } = await mountAudioCard({ dataset: { triggerFileDialog: true } })

    await waitFor(() => {
      expect(clickSpy).toHaveBeenCalledTimes(1)
    })

    await waitFor(() => {
      expect(readTriggerFileDialog(kit, nodeKey)).toBe(false)
    })
  })

  it('uploads the initial file when the card has no src', async () => {
    const upload = vi.fn(() => Promise.resolve(undefined))
    const file = new File(['audio'], 'episode.mp3', { type: 'audio/mpeg' })

    const { nodeKey } = await mountAudioCard({ dataset: { initialFile: file }, upload })

    await waitFor(() => {
      expect(upload).toHaveBeenCalledWith([file], { resumeKey: nodeKey })
    })

    expect(createObjectURLSpy).toHaveBeenCalledExactlyOnceWith(file)
    expect(revokeObjectURLSpy).toHaveBeenCalledExactlyOnceWith('blob:audio-preview')
  })

  it('does not upload the initial file when the card already has a src', async () => {
    const upload = vi.fn(() => Promise.resolve(undefined))
    const file = new File(['audio'], 'episode.mp3', { type: 'audio/mpeg' })

    await mountAudioCard({ dataset: { src: '/audio.mp3', initialFile: file }, upload })

    await act(async () => undefined)
    expect(upload).not.toHaveBeenCalled()
  })

  it('does not upload the initial file while the uploader is loading', async () => {
    const upload = vi.fn(() => Promise.resolve(undefined))
    const file = new File(['audio'], 'episode.mp3', { type: 'audio/mpeg' })

    await mountAudioCard({ dataset: { initialFile: file }, upload, isLoading: true })

    await act(async () => undefined)
    expect(upload).not.toHaveBeenCalled()
  })

  describe('action toolbar', () => {
    function getToolbars() {
      return document.body.querySelectorAll('[data-inkling-card-toolbar="audio"]')
    }

    it('hides the toolbar when the card is not selected', async () => {
      await mountAudioCard({ dataset: POPULATED_DATASET, selected: false })

      expect(getToolbars()).toHaveLength(0)
    })

    it('hides the toolbar while the card is editing', async () => {
      const { kit, nodeKey } = await mountAudioCard({ dataset: POPULATED_DATASET })
      await kit.selectCard(nodeKey, { editing: true })

      expect(getToolbars()).toHaveLength(0)
    })

    it('hides the toolbar when the card has no src', async () => {
      await mountAudioCard({ dataset: { src: '', title: 'Episode 1', duration: 125 } })

      expect(getToolbars()).toHaveLength(0)
    })

    it('renders edit, separator, and snippet items when selected and populated', async () => {
      await mountAudioCard({ dataset: POPULATED_DATASET, cardConfig: { createSnippet: vi.fn() } })

      const toolbars = getToolbars()
      expect(toolbars).toHaveLength(1)
      const toolbar = toolbars[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(3)

      const labels = Array.from(toolbar.querySelectorAll('button')).map((button) => button.getAttribute('aria-label'))
      expect(labels).toEqual(['Edit', 'Save as snippet'])
      expect(toolbar.querySelectorAll('button svg')).toHaveLength(2)
      expect(screen.getByTestId('create-snippet')).toBeTruthy()
    })

    it('hides the snippet item and its separator when createSnippet is not configured', async () => {
      await mountAudioCard({ dataset: POPULATED_DATASET })

      const toolbar = getToolbars()[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(1)
      expect(screen.queryByTestId('create-snippet')).toBeNull()
    })

    it('dispatches EDIT_CARD_COMMAND for the card when the edit item is clicked', async () => {
      const { kit, nodeKey } = await mountAudioCard({ dataset: POPULATED_DATASET })
      const dispatchSpy = vi.spyOn(kit.editor, 'dispatchCommand')

      fireEvent.click(screen.getByRole('button', { name: 'Edit' }))

      expect(dispatchSpy).toHaveBeenCalledWith(EDIT_CARD_COMMAND, { cardKey: nodeKey })
    })

    it('swaps the menu toolbar for the snippet input when the snippet item is clicked', async () => {
      await mountAudioCard({ dataset: POPULATED_DATASET, cardConfig: { createSnippet: vi.fn() } })

      fireEvent.click(screen.getByTestId('create-snippet'))

      const toolbars = getToolbars()
      expect(toolbars).toHaveLength(1)
      expect(toolbars[0].querySelector('ul')).toBeNull()
      expect(toolbars[0].querySelector('[data-testid="snippet-name"]')).toBeTruthy()
    })
  })
})
