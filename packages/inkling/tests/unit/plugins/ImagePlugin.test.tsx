import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { ImageNode, type ImageNodeInstance, INSERT_IMAGE_COMMAND } from '@kobato/document/nodes/ImageNode'
import { INSERT_MEDIA_COMMAND } from '@kobato/inkling/plugins/behaviour/clipboard-protocol'
import { INSERT_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { CardInsertPlugin } from '@kobato/inkling/plugins/CardInsertPlugin'
import { mockComposerContext } from '@kobato/inkling/tests/utils/composer-context'
import { createTestEditor } from '@kobato/inkling/tests/utils/test-editor'
import { act, renderHook } from '@testing-library/react'
import { $createParagraphNode, $createTextNode, $getRoot, type LexicalEditor } from 'lexical'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@lexical/react/LexicalComposerContext', () => ({
  useLexicalComposerContext: vi.fn(),
}))

describe('Image insert commands (CardInsertPlugin)', () => {
  let editor: LexicalEditor

  beforeEach(() => {
    vi.clearAllMocks()
    editor = createTestEditor({ nodes: [ImageNode], headless: false })
    mockComposerContext(editor)
  })

  it('returns null', () => {
    const { result } = renderHook(() => CardInsertPlugin())
    expect(result.current).toBeNull()
  })

  it('registers INSERT_IMAGE_COMMAND and dispatches INSERT_CARD_COMMAND', async () => {
    const dispatchCommandSpy = vi.spyOn(editor, 'dispatchCommand')

    renderHook(() => CardInsertPlugin())

    await act(async () => {
      editor.update(() => {
        $getRoot().append($createParagraphNode().append($createTextNode('')))
      })
    })

    await act(async () => {
      editor.dispatchCommand(INSERT_IMAGE_COMMAND, { src: 'https://example.com/image.png' })
    })

    const insertPayload: unknown = dispatchCommandSpy.mock.calls.find(
      ([command]) => command === INSERT_CARD_COMMAND,
    )?.[1]
    expect(unsafeCast<{ cardNode: ImageNodeInstance }>(insertPayload).cardNode).toBeInstanceOf(ImageNode)
  })

  it('registers INSERT_MEDIA_COMMAND for image type', async () => {
    const dispatchCommandSpy = vi.spyOn(editor, 'dispatchCommand')

    renderHook(() => CardInsertPlugin())

    await act(async () => {
      editor.dispatchCommand(INSERT_MEDIA_COMMAND, {
        type: 'image',
        file: new File([], 'test.png', { type: 'image/png' }),
      })
    })

    const mediaPayload: unknown = dispatchCommandSpy.mock.calls.find(
      ([command]) => command === INSERT_IMAGE_COMMAND,
    )?.[1]
    expect(unsafeCast<{ initialFile: File }>(mediaPayload).initialFile).toBeInstanceOf(File)
  })

  it('does nothing for non-image INSERT_MEDIA_COMMAND', async () => {
    renderHook(() => CardInsertPlugin())

    const dispatchCommandSpy = vi.spyOn(editor, 'dispatchCommand')

    await act(async () => {
      editor.dispatchCommand(INSERT_MEDIA_COMMAND, {
        type: 'video',
        file: new File([], 'test.mp4', { type: 'video/mp4' }),
      })
    })

    expect(dispatchCommandSpy).toHaveBeenCalledTimes(1)
  })

  it('does not dispatch INSERT_CARD_COMMAND for invalid dataset', async () => {
    renderHook(() => CardInsertPlugin())

    const dispatchCommandSpy = vi.spyOn(editor, 'dispatchCommand')

    await act(async () => {
      Reflect.apply(editor.dispatchCommand.bind(editor), editor, [INSERT_IMAGE_COMMAND, 'not-an-object'])
    })

    expect(dispatchCommandSpy).toHaveBeenCalledTimes(1)
  })
})
