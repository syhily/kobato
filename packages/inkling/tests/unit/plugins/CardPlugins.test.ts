import { INSERT_AUDIO_COMMAND } from '@kobato/document/nodes/AudioNode'
import { INSERT_BOOKMARK_COMMAND } from '@kobato/document/nodes/BookmarkNode'
import { INSERT_BUTTON_COMMAND } from '@kobato/document/nodes/ButtonNode'
import { INSERT_CALLOUT_COMMAND } from '@kobato/document/nodes/CalloutNode'
import { INSERT_FILE_COMMAND } from '@kobato/document/nodes/FileNode'
import { INSERT_GALLERY_COMMAND } from '@kobato/document/nodes/GalleryNode'
import { INSERT_TOGGLE_COMMAND } from '@kobato/document/nodes/ToggleNode'
import { INSERT_VIDEO_COMMAND } from '@kobato/document/nodes/VideoNode'
import { INSERT_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { $createParagraphNode, $createTextNode, $getRoot, COMMAND_PRIORITY_CRITICAL } from 'lexical'
import { describe, expect, it } from 'vitest'

async function openComposer(): Promise<ComposerKit> {
  return renderInComposer()
}

describe('Card insert commands (CardInsertPlugin)', () => {
  it('audio insert dispatches INSERT_CARD_COMMAND for an audio dataset', async () => {
    const kit = await openComposer()

    let dispatchedCardNode
    const removeListener = kit.editor.registerCommand(
      INSERT_CARD_COMMAND,
      (payload) => {
        dispatchedCardNode = payload.cardNode
        return false
      },
      COMMAND_PRIORITY_CRITICAL,
    )

    const dispatched = kit.editor.dispatchCommand(INSERT_AUDIO_COMMAND, { initialFile: undefined })
    expect(dispatched).toBe(true)
    expect(dispatchedCardNode).toBeDefined()

    removeListener()
  })

  it('bookmark insert requires a range selection and dispatches INSERT_CARD_COMMAND', async () => {
    const kit = await openComposer()

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      root.clear()
      const paragraph = $createParagraphNode()
      paragraph.append($createTextNode('https://example.com'))
      root.append(paragraph)
      paragraph.select(0, 23)
    })

    let dispatchedCardNode
    const removeListener = kit.editor.registerCommand(
      INSERT_CARD_COMMAND,
      (payload) => {
        dispatchedCardNode = payload.cardNode
        return false
      },
      COMMAND_PRIORITY_CRITICAL,
    )

    const dispatched = kit.editor.dispatchCommand(INSERT_BOOKMARK_COMMAND, { url: 'https://example.com' })
    expect(dispatched).toBe(true)
    expect(dispatchedCardNode).toBeDefined()

    removeListener()
  })

  it('button insert rejects non-object payloads', async () => {
    const kit = await openComposer()

    const dispatched: unknown = Reflect.apply(kit.editor.dispatchCommand.bind(kit.editor), kit.editor, [
      INSERT_BUTTON_COMMAND,
      null,
    ])
    expect(dispatched).toBe(false)
  })

  it('callout insert dispatches INSERT_CARD_COMMAND for a callout dataset', async () => {
    const kit = await openComposer()

    let dispatchedCardNode
    const removeListener = kit.editor.registerCommand(
      INSERT_CARD_COMMAND,
      (payload) => {
        dispatchedCardNode = payload.cardNode
        return false
      },
      COMMAND_PRIORITY_CRITICAL,
    )

    const dispatched = kit.editor.dispatchCommand(INSERT_CALLOUT_COMMAND, { calloutText: 'Hello' })
    expect(dispatched).toBe(true)
    expect(dispatchedCardNode).toBeDefined()

    removeListener()
  })

  it('file insert dispatches INSERT_CARD_COMMAND for a file dataset', async () => {
    const kit = await openComposer()

    let dispatchedCardNode
    const removeListener = kit.editor.registerCommand(
      INSERT_CARD_COMMAND,
      (payload) => {
        dispatchedCardNode = payload.cardNode
        return false
      },
      COMMAND_PRIORITY_CRITICAL,
    )

    const dispatched = kit.editor.dispatchCommand(INSERT_FILE_COMMAND, { src: 'file.pdf' })
    expect(dispatched).toBe(true)
    expect(dispatchedCardNode).toBeDefined()

    removeListener()
  })

  it('gallery insert dispatches INSERT_CARD_COMMAND for a gallery dataset', async () => {
    const kit = await openComposer()

    let dispatchedCardNode
    const removeListener = kit.editor.registerCommand(
      INSERT_CARD_COMMAND,
      (payload) => {
        dispatchedCardNode = payload.cardNode
        return false
      },
      COMMAND_PRIORITY_CRITICAL,
    )

    const dispatched = kit.editor.dispatchCommand(INSERT_GALLERY_COMMAND, { images: [] })
    expect(dispatched).toBe(true)
    expect(dispatchedCardNode).toBeDefined()

    removeListener()
  })

  it('toggle insert dispatches INSERT_CARD_COMMAND for a toggle dataset', async () => {
    const kit = await openComposer()

    let dispatchedCardNode
    const removeListener = kit.editor.registerCommand(
      INSERT_CARD_COMMAND,
      (payload) => {
        dispatchedCardNode = payload.cardNode
        return false
      },
      COMMAND_PRIORITY_CRITICAL,
    )

    const dispatched = kit.editor.dispatchCommand(INSERT_TOGGLE_COMMAND, { heading: 'Title' })
    expect(dispatched).toBe(true)
    expect(dispatchedCardNode).toBeDefined()

    removeListener()
  })

  it('video insert dispatches INSERT_CARD_COMMAND for a video dataset', async () => {
    const kit = await openComposer()

    let dispatchedCardNode
    const removeListener = kit.editor.registerCommand(
      INSERT_CARD_COMMAND,
      (payload) => {
        dispatchedCardNode = payload.cardNode
        return false
      },
      COMMAND_PRIORITY_CRITICAL,
    )

    const dispatched = kit.editor.dispatchCommand(INSERT_VIDEO_COMMAND, { src: 'video.mp4' })
    expect(dispatched).toBe(true)
    expect(dispatchedCardNode).toBeDefined()

    removeListener()
  })
})
