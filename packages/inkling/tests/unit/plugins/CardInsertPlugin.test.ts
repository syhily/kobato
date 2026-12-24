import type { InsertCardPayload } from '@kobato/inkling/plugins/behaviour/types'
import type { AnyLexicalCommand, Klass, LexicalNode } from 'lexical'

import { AudioNode, INSERT_AUDIO_COMMAND } from '@kobato/document/nodes/AudioNode'
import { BookmarkNode, INSERT_BOOKMARK_COMMAND } from '@kobato/document/nodes/BookmarkNode'
import { ButtonNode, INSERT_BUTTON_COMMAND } from '@kobato/document/nodes/ButtonNode'
import { CalloutNode, INSERT_CALLOUT_COMMAND } from '@kobato/document/nodes/CalloutNode'
import { FileNode, INSERT_FILE_COMMAND } from '@kobato/document/nodes/FileNode'
import { GalleryNode, INSERT_GALLERY_COMMAND } from '@kobato/document/nodes/GalleryNode'
import { HtmlNode, INSERT_HTML_COMMAND } from '@kobato/document/nodes/HtmlNode'
import { ImageNode, INSERT_IMAGE_COMMAND } from '@kobato/document/nodes/ImageNode'
import { ToggleNode, INSERT_TOGGLE_COMMAND } from '@kobato/document/nodes/ToggleNode'
import { VideoNode, INSERT_VIDEO_COMMAND } from '@kobato/document/nodes/VideoNode'
import { HeaderNode, INSERT_HEADER_COMMAND } from '@kobato/inkling/nodes/HeaderNode'
import { INSERT_MEDIA_COMMAND } from '@kobato/inkling/plugins/behaviour/clipboard-protocol'
import { INSERT_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { CardInsertPlugin } from '@kobato/inkling/plugins/CardInsertPlugin'
import { renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { tick, updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { $createParagraphNode, $createTextNode, $getRoot, COMMAND_PRIORITY_CRITICAL } from 'lexical'
import { describe, expect, it, vi } from 'vitest'

async function openComposer(): Promise<ComposerKit> {
  return renderInComposer()
}

async function mountOwnCardInsertPlugin(kit: ComposerKit) {
  const hook = kit.renderHook(() => CardInsertPlugin())
  await tick()
  return hook
}

function captureInsertCard(editor: ComposerKit['editor']) {
  const ref: { payload: InsertCardPayload | undefined } = { payload: undefined }
  const removeListener = editor.registerCommand(
    INSERT_CARD_COMMAND,
    (payload) => {
      ref.payload = payload
      return false
    },
    COMMAND_PRIORITY_CRITICAL,
  )
  return { ref, removeListener }
}

interface MatrixRow {
  card: string
  node: Klass<LexicalNode>
  command: AnyLexicalCommand
  dataset: unknown
  openInEditMode: boolean
  requiresRangeSelection?: boolean
}

const INSERT_MATRIX: MatrixRow[] = [
  { card: 'audio', node: AudioNode, command: INSERT_AUDIO_COMMAND, dataset: {}, openInEditMode: false },
  {
    card: 'bookmark',
    node: BookmarkNode,
    command: INSERT_BOOKMARK_COMMAND,
    dataset: { url: 'https://example.com' },
    openInEditMode: false,
    requiresRangeSelection: true,
  },
  { card: 'button', node: ButtonNode, command: INSERT_BUTTON_COMMAND, dataset: {}, openInEditMode: true },
  {
    card: 'callout',
    node: CalloutNode,
    command: INSERT_CALLOUT_COMMAND,
    dataset: { calloutText: 'Hello' },
    openInEditMode: true,
  },
  { card: 'file', node: FileNode, command: INSERT_FILE_COMMAND, dataset: { src: 'file.pdf' }, openInEditMode: false },
  {
    card: 'gallery',
    node: GalleryNode,
    command: INSERT_GALLERY_COMMAND,
    dataset: { images: [] },
    openInEditMode: false,
  },
  {
    card: 'header',
    node: HeaderNode,
    command: INSERT_HEADER_COMMAND,
    dataset: { version: 2 },
    openInEditMode: true,
  },
  {
    card: 'html',
    node: HtmlNode,
    command: INSERT_HTML_COMMAND,
    dataset: { html: '<p>Hello</p>' },
    openInEditMode: true,
  },
  {
    card: 'image',
    node: ImageNode,
    command: INSERT_IMAGE_COMMAND,
    dataset: { src: 'https://example.com/image.png' },
    openInEditMode: false,
  },
  {
    card: 'toggle',
    node: ToggleNode,
    command: INSERT_TOGGLE_COMMAND,
    dataset: { heading: 'Title' },
    openInEditMode: true,
  },
  {
    card: 'video',
    node: VideoNode,
    command: INSERT_VIDEO_COMMAND,
    dataset: { src: 'video.mp4' },
    openInEditMode: false,
  },
]

describe('CardInsertPlugin', () => {
  it.each(INSERT_MATRIX)(
    '$card: a valid dataset returns true and fires INSERT_CARD_COMMAND with the wrapper node and matrix openInEditMode',
    async ({ node, command, dataset, openInEditMode, requiresRangeSelection }) => {
      const kit = await openComposer()

      if (requiresRangeSelection) {
        await updateEditor(kit.editor, () => {
          const root = $getRoot()
          root.clear()
          const paragraph = $createParagraphNode()
          paragraph.append($createTextNode('https://example.com'))
          root.append(paragraph)
          paragraph.select(0, 23)
        })
      }

      const { ref, removeListener } = captureInsertCard(kit.editor)

      const dispatched = kit.editor.dispatchCommand(command, dataset)
      expect(dispatched).toBe(true)
      expect(ref.payload).toBeDefined()
      expect(ref.payload?.cardNode).toBeInstanceOf(node)
      if (openInEditMode) {
        expect(ref.payload).toHaveProperty('openInEditMode', true)
      } else {
        expect(ref.payload).not.toHaveProperty('openInEditMode')
      }

      removeListener()
    },
  )

  it.each(INSERT_MATRIX.filter(({ card }) => ['header', 'html', 'video'].includes(card)))(
    '$card: null, string, and array payloads return false and never fire INSERT_CARD_COMMAND',
    async ({ command }) => {
      const kit = await openComposer()

      const { ref, removeListener } = captureInsertCard(kit.editor)

      expect(kit.editor.dispatchCommand(command, null)).toBe(false)
      expect(kit.editor.dispatchCommand(command, 'not-an-object')).toBe(false)
      expect(kit.editor.dispatchCommand(command, [])).toBe(false)
      expect(ref.payload).toBeUndefined()

      removeListener()
    },
  )

  it('bookmark: with no range selection the insert command returns false and never fires INSERT_CARD_COMMAND', async () => {
    const kit = await openComposer()

    const { ref, removeListener } = captureInsertCard(kit.editor)

    expect(kit.editor.dispatchCommand(INSERT_BOOKMARK_COMMAND, { url: 'https://example.com' })).toBe(false)
    expect(ref.payload).toBeUndefined()

    removeListener()
  })

  it("audio: claims INSERT_MEDIA_COMMAND for the 'audio' type and re-dispatches INSERT_AUDIO_COMMAND", async () => {
    const kit = await openComposer()

    const dispatchSpy = vi.spyOn(kit.editor, 'dispatchCommand')
    const file = new File([], 'test.mp3', { type: 'audio/mpeg' })

    const claimed = kit.editor.dispatchCommand(INSERT_MEDIA_COMMAND, { type: 'audio', file })
    expect(claimed).toBe(true)
    expect(dispatchSpy).toHaveBeenCalledWith(INSERT_AUDIO_COMMAND, { initialFile: file })
  })

  it("video: claims INSERT_MEDIA_COMMAND for the 'video' type and re-dispatches INSERT_VIDEO_COMMAND", async () => {
    const kit = await openComposer()

    const dispatchSpy = vi.spyOn(kit.editor, 'dispatchCommand')
    const file = new File([], 'test.mp4', { type: 'video/mp4' })

    const claimed = kit.editor.dispatchCommand(INSERT_MEDIA_COMMAND, { type: 'video', file })
    expect(claimed).toBe(true)
    expect(dispatchSpy).toHaveBeenCalledWith(INSERT_VIDEO_COMMAND, { initialFile: file })
  })

  it("media: a 'file'-type payload is claimed by no handler (the File gap, pinned as current behavior)", async () => {
    const kit = await openComposer()

    const file = new File([], 'test.pdf', { type: 'application/pdf' })
    expect(kit.editor.dispatchCommand(INSERT_MEDIA_COMMAND, { type: 'file', file })).toBe(false)
  })

  it('header: registers its insert command once per mount, not once per render', async () => {
    const kit = await renderInComposer()
    const registerSpy = vi.spyOn(kit.editor, 'registerCommand')

    const headerRegistrations = () =>
      registerSpy.mock.calls.filter(([command]) => command === INSERT_HEADER_COMMAND).length

    const hook = await mountOwnCardInsertPlugin(kit)
    expect(headerRegistrations()).toBe(1)

    hook.rerender()
    hook.rerender()
    expect(headerRegistrations()).toBe(1)
  })
})
