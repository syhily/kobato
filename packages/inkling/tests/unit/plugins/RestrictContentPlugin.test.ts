import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import {
  MIME_TEXT_HTML,
  MIME_TEXT_PLAIN,
  PASTE_MARKDOWN_COMMAND,
} from '@kobato/inkling/plugins/behaviour/clipboard-protocol'
import { loadPasteDialectChunk } from '@kobato/inkling/plugins/behaviour/paste-dialect-chunk'
import { CORE_PLUGINS } from '@kobato/inkling/plugins/CorePlugins'
import { RestrictContentPlugin } from '@kobato/inkling/plugins/RestrictContentPlugin'
import { renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { $createParagraphNode, $createTextNode, $getRoot, COMMAND_PRIORITY_LOW, PASTE_COMMAND } from 'lexical'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

const QUIET_CORE_PLUGINS = CORE_PLUGINS.filter((entry) => entry.key !== 'markdown-paste')

async function mountRestrictContent(paragraphs: number): Promise<ComposerKit> {
  const kit = await renderInComposer({ editor: { corePlugins: QUIET_CORE_PLUGINS } })
  kit.renderHook(() => RestrictContentPlugin({ paragraphs }))
  return kit
}

async function openComposer(): Promise<ComposerKit> {
  return renderInComposer({ editor: { corePlugins: QUIET_CORE_PLUGINS } })
}

beforeAll(() => loadPasteDialectChunk())

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('RestrictContentPlugin', () => {
  it('mount smoke: the registered transform applies the restriction on update', async () => {
    const kit = await mountRestrictContent(2)

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      root.clear()
      root.append($createParagraphNode().append($createTextNode('one')))
      root.append($createParagraphNode().append($createTextNode('two')))
      root.append($createParagraphNode().append($createTextNode('three')))
      root.selectEnd()
    })

    kit.editor.getEditorState().read(() => {
      expect($getRoot().getChildrenSize()).toBe(2)
    })
  })

  it('calls preventDefault on the plain-text markdown paste path', async () => {
    const kit = await mountRestrictContent(2)

    vi.stubGlobal('ClipboardEvent', class extends Event {})

    const preventDefault = vi.fn()
    const clipboardData = unsafeCast<DataTransfer>({
      getData: (mime: string) => (mime === MIME_TEXT_PLAIN ? 'hello world' : mime === MIME_TEXT_HTML ? '' : ''),
    })

    const event = new ClipboardEvent('paste')
    Object.defineProperty(event, 'clipboardData', { value: clipboardData })
    Object.defineProperty(event, 'preventDefault', { value: preventDefault })

    const handled = kit.editor.dispatchCommand(PASTE_COMMAND, event)

    expect(handled).toBe(true)
    expect(preventDefault).toHaveBeenCalled()
  })

  it('wins over an earlier-registered low-priority general paste handler', async () => {
    const kit = await openComposer()

    const generalHandler = vi.fn(() => true)
    kit.editor.registerCommand(PASTE_COMMAND, generalHandler, COMMAND_PRIORITY_LOW)

    kit.renderHook(() => RestrictContentPlugin({ paragraphs: 1 }))

    const markdownPayloads: Array<{ text: string; allowBr: boolean }> = []
    kit.editor.registerCommand(
      PASTE_MARKDOWN_COMMAND,
      (payload) => {
        markdownPayloads.push(payload)
        return true
      },
      COMMAND_PRIORITY_LOW,
    )

    vi.stubGlobal('ClipboardEvent', class extends Event {})

    const event = new ClipboardEvent('paste')
    Object.defineProperty(event, 'clipboardData', {
      value: {
        getData: (mime: string) => (mime === MIME_TEXT_PLAIN ? 'hello world' : ''),
        types: [MIME_TEXT_PLAIN],
      },
    })

    const handled = kit.editor.dispatchCommand(PASTE_COMMAND, event)

    expect(handled).toBe(true)
    expect(generalHandler).not.toHaveBeenCalled()
    expect(markdownPayloads).toEqual([{ text: 'hello world', allowBr: false }])
  })
})
