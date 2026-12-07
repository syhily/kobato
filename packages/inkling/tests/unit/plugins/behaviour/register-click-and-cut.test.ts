import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { $createImageNode, ImageNode } from '@kobato/document/nodes/ImageNode'
import { registerCardDecorateAdapter } from '@kobato/inkling/nodes/decorate-card'
import { registerClickAndCut } from '@kobato/inkling/plugins/behaviour/register-click-and-cut'
import { updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import {
  $getRoot,
  $getSelection,
  $isNodeSelection,
  createEditor,
  CLICK_COMMAND,
  CUT_COMMAND,
  type LexicalEditor,
} from 'lexical'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

registerCardDecorateAdapter()

function createTestEditor() {
  return createEditor({
    namespace: 'test',
    nodes: [ImageNode],
    onError: () => undefined,
  })
}

describe('registerClickAndCut', () => {
  let editor: LexicalEditor

  beforeEach(() => {
    editor = createTestEditor()
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('registers click and cut command listeners and returns a cleanup function', () => {
    const cleanup = registerClickAndCut(editor)

    expect(typeof cleanup).toBe('function')
    cleanup()
  })

  it('swallows cut events originating from a card input until cleanup', () => {
    const input = document.createElement('input')
    document.body.appendChild(input)
    const cleanup = registerClickAndCut(editor)

    const event = unsafeCast<ClipboardEvent>({ target: input })
    expect(editor.dispatchCommand(CUT_COMMAND, event)).toBe(true)

    cleanup()

    expect(editor.dispatchCommand(CUT_COMMAND, unsafeCast<ClipboardEvent>({ target: input }))).toBe(false)
  })

  it('lets cut events from ordinary targets fall through to Lexical', () => {
    const cleanup = registerClickAndCut(editor)

    const event = unsafeCast<ClipboardEvent>({ target: document.body })
    expect(editor.dispatchCommand(CUT_COMMAND, event)).toBe(false)

    cleanup()
  })

  it('lets clicks on ordinary elements fall through to Lexical', () => {
    const cleanup = registerClickAndCut(editor)

    const event = unsafeCast<MouseEvent>({ target: document.createElement('p') })
    expect(editor.dispatchCommand(CLICK_COMMAND, event)).toBe(false)

    cleanup()
  })

  it('selects the card when its decorator element is clicked', async () => {
    const root = document.createElement('div')
    root.contentEditable = 'true'
    root.setAttribute('data-lexical-editor', 'true')
    document.body.appendChild(root)
    editor.setRootElement(root)

    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      bottom: 0,
      height: 0,
      left: 0,
      right: 0,
      top: 0,
      width: 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect)

    let cardKey = ''
    await updateEditor(editor, () => {
      const image = $createImageNode({ src: '/image.png' })
      $getRoot().append(image)
      cardKey = image.getKey()
    })

    const cleanup = registerClickAndCut(editor)

    const decoratorElement = root.querySelector('[data-lexical-decorator="true"]')
    expect(decoratorElement).not.toBeNull()

    const preventDefault = vi.fn()
    const event = unsafeCast<MouseEvent>({ target: decoratorElement, preventDefault })
    let result = false
    await new Promise<void>((resolve) => {
      editor.update(
        () => {
          result = editor.dispatchCommand(CLICK_COMMAND, event)
        },
        { onUpdate: () => resolve() },
      )
    })

    expect(result).toBe(true)
    expect(preventDefault).toHaveBeenCalled()
    editor.getEditorState().read(() => {
      const selection = $getSelection()
      expect($isNodeSelection(selection)).toBe(true)
      expect($isNodeSelection(selection) && selection.has(cardKey)).toBe(true)
    })

    cleanup()
    rectSpy.mockRestore()
    root.remove()
  })
})
