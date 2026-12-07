import { type ImageNodeInstance, $createImageNode } from '@kobato/document/nodes/ImageNode'
import {
  DESELECT_CARD_COMMAND,
  INSERT_CARD_COMMAND,
  SELECT_CARD_COMMAND,
} from '@kobato/inkling/plugins/behaviour/commands'
import { CORE_PLUGINS } from '@kobato/inkling/plugins/CorePlugins'
import InklingBehaviourPlugin from '@kobato/inkling/plugins/InklingBehaviourPlugin'
import { renderInComposer, type ComposerKit, type ComposerRenderedHook } from '@kobato/inkling/tests/utils/composer-kit'
import { updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import {
  COMMAND_PRIORITY_HIGH,
  COMMAND_PRIORITY_NORMAL,
  $createParagraphNode,
  $createTextNode,
  $getRoot,
} from 'lexical'
import { describe, expect, it, vi } from 'vitest'

const CORE_PLUGINS_WITHOUT_BEHAVIOUR = CORE_PLUGINS.filter((entry) => entry.key !== 'behaviour')

async function renderBehaviourPlugin(): Promise<{ kit: ComposerKit } & ComposerRenderedHook<null>> {
  const kit = await renderInComposer({ editor: { corePlugins: CORE_PLUGINS_WITHOUT_BEHAVIOUR } })
  return { kit, ...kit.renderHook(() => InklingBehaviourPlugin({})) }
}

describe('InklingBehaviourPlugin', () => {
  it('renders and registers commands as an aggregator', async () => {
    const { kit } = await renderBehaviourPlugin()

    let imageNode: ImageNodeInstance
    let insertedCardNode
    let insertDispatched = false
    let selectDispatched = false
    const removeListener = kit.editor.registerCommand(
      INSERT_CARD_COMMAND,
      (payload) => {
        insertedCardNode = payload.cardNode
        return false
      },
      COMMAND_PRIORITY_NORMAL,
    )

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      root.clear()
      const paragraph = $createParagraphNode()
      paragraph.append($createTextNode('hello'))
      root.append(paragraph)
      paragraph.select()

      imageNode = $createImageNode({ src: '/image.png' })
      insertDispatched = kit.editor.dispatchCommand(INSERT_CARD_COMMAND, { cardNode: imageNode })
    })

    await updateEditor(kit.editor, () => {
      selectDispatched = kit.editor.dispatchCommand(SELECT_CARD_COMMAND, { cardKey: imageNode!.getKey() })
    })

    expect(insertDispatched).toBe(true)
    expect(insertedCardNode).toBeDefined()
    expect(kit.cardSelectionStore.getState().selectedCardKey).toBe(imageNode!.getKey())
    expect(selectDispatched).toBe(true)

    removeListener()
  })

  it('registers its command listeners once per mount, not per render', async () => {
    const kit = await renderInComposer({ editor: { corePlugins: CORE_PLUGINS_WITHOUT_BEHAVIOUR } })
    const registerCommandSpy = vi.spyOn(kit.editor, 'registerCommand')

    const { rerender, unmount } = kit.renderHook(() => InklingBehaviourPlugin({}))
    const registrationsAfterMount = registerCommandSpy.mock.calls.length
    expect(registrationsAfterMount).toBeGreaterThan(0)

    rerender()
    rerender()
    rerender()

    expect(registerCommandSpy.mock.calls.length).toBe(registrationsAfterMount)
    unmount()
  })

  it('scopes outside-click deselect to the editor root when no containerElem is passed', async () => {
    const { kit } = await renderBehaviourPlugin()

    const querySelectorSpy = vi.spyOn(document, 'querySelector')

    let cardKey = ''
    await updateEditor(kit.editor, () => {
      const image = $createImageNode({ src: '/image.png' })
      $getRoot().append(image)
      cardKey = image.getKey()
    })

    await updateEditor(kit.editor, () => {
      kit.editor.dispatchCommand(SELECT_CARD_COMMAND, { cardKey })
    })

    const deselected: string[] = []
    const unregister = kit.editor.registerCommand(
      DESELECT_CARD_COMMAND,
      ({ cardKey: deselectedKey }) => {
        deselected.push(deselectedKey)
        return false
      },
      COMMAND_PRIORITY_HIGH,
    )

    const outsideElement = document.createElement('div')
    document.body.appendChild(outsideElement)
    outsideElement.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))

    expect(deselected).toEqual([cardKey])

    expect(querySelectorSpy).not.toHaveBeenCalledWith('.inkling-editor')

    unregister()
    querySelectorSpy.mockRestore()
    outsideElement.remove()
  })
})
