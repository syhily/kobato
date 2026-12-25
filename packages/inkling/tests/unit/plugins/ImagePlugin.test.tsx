import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { ImageNode, type ImageNodeInstance, INSERT_IMAGE_COMMAND } from '@kobato/document/nodes/ImageNode'
import { VideoNode } from '@kobato/document/nodes/VideoNode'
import { INSERT_MEDIA_COMMAND } from '@kobato/inkling/plugins/behaviour/clipboard-protocol'
import { INSERT_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { CardInsertPlugin } from '@kobato/inkling/plugins/CardInsertPlugin'
import { renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { TEST_COMPOSER_NODES } from '@kobato/inkling/tests/utils/composer-nodes'
import { act } from '@testing-library/react'
import { $createParagraphNode, $createTextNode, $getRoot, type CreateEditorArgs } from 'lexical'
import { describe, expect, it, vi } from 'vitest'

const NODES_WITHOUT_VIDEO_MEDIA_CLAIM = TEST_COMPOSER_NODES.filter(
  (node) => node !== testFixture<NonNullable<CreateEditorArgs['nodes']>[number]>(VideoNode),
)

async function openComposer(): Promise<{ kit: ComposerKit }> {
  const kit = await renderInComposer({ nodes: NODES_WITHOUT_VIDEO_MEDIA_CLAIM })
  return { kit }
}

describe('Image insert commands (CardInsertPlugin)', () => {
  it('returns null', async () => {
    const { kit } = await openComposer()
    const hook = kit.renderHook(() => CardInsertPlugin())
    expect(hook.result.current).toBeNull()
  })

  it('registers INSERT_IMAGE_COMMAND and dispatches INSERT_CARD_COMMAND', async () => {
    const { kit } = await openComposer()
    const dispatchCommandSpy = vi.spyOn(kit.editor, 'dispatchCommand')

    await act(async () => {
      kit.editor.update(() => {
        $getRoot().append($createParagraphNode().append($createTextNode('')))
      })
    })

    await act(async () => {
      kit.editor.dispatchCommand(INSERT_IMAGE_COMMAND, { src: 'https://example.com/image.png' })
    })

    const insertPayload: unknown = dispatchCommandSpy.mock.calls.find(
      ([command]) => command === INSERT_CARD_COMMAND,
    )?.[1]
    expect(testFixture<{ cardNode: ImageNodeInstance }>(insertPayload).cardNode).toBeInstanceOf(ImageNode)
  })

  it('registers INSERT_MEDIA_COMMAND for image type', async () => {
    const { kit } = await openComposer()
    const dispatchCommandSpy = vi.spyOn(kit.editor, 'dispatchCommand')

    await act(async () => {
      kit.editor.dispatchCommand(INSERT_MEDIA_COMMAND, {
        type: 'image',
        file: new File([], 'test.png', { type: 'image/png' }),
      })
    })

    const mediaPayload: unknown = dispatchCommandSpy.mock.calls.find(
      ([command]) => command === INSERT_IMAGE_COMMAND,
    )?.[1]
    expect(testFixture<{ initialFile: File }>(mediaPayload).initialFile).toBeInstanceOf(File)
  })

  it('does nothing for non-image INSERT_MEDIA_COMMAND', async () => {
    const { kit } = await openComposer()

    const dispatchCommandSpy = vi.spyOn(kit.editor, 'dispatchCommand')

    await act(async () => {
      kit.editor.dispatchCommand(INSERT_MEDIA_COMMAND, {
        type: 'video',
        file: new File([], 'test.mp4', { type: 'video/mp4' }),
      })
    })

    expect(dispatchCommandSpy).toHaveBeenCalledTimes(1)
  })

  it('does not dispatch INSERT_CARD_COMMAND for invalid dataset', async () => {
    const { kit } = await openComposer()

    const dispatchCommandSpy = vi.spyOn(kit.editor, 'dispatchCommand')

    await act(async () => {
      Reflect.apply(kit.editor.dispatchCommand.bind(kit.editor), kit.editor, [INSERT_IMAGE_COMMAND, 'not-an-object'])
    })

    expect(dispatchCommandSpy).toHaveBeenCalledTimes(1)
  })
})
