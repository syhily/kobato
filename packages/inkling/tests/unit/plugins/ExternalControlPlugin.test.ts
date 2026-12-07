import type { ExternalControlAPI } from '@kobato/inkling/plugins/ExternalControlPlugin'

import { $createHorizontalRuleNode } from '@kobato/document/nodes/HorizontalRuleNode'
import { renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { tick, updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { $createParagraphNode, $createTextNode, $getRoot } from 'lexical'
import { describe, expect, it, vi } from 'vitest'

async function mountComposerWithExternalControl(): Promise<{
  api: ExternalControlAPI
  kit: ComposerKit
  registerAPI: (api: ExternalControlAPI | null) => void
}> {
  const registerAPI = vi.fn<(api: ExternalControlAPI | null) => void>()
  const kit = await renderInComposer({ editor: { registerAPI } })
  const api = registerAPI.mock.calls[0]?.[0]
  if (!api) {
    throw new Error('expected the plugin to register an API object')
  }
  return { api, kit, registerAPI }
}

describe('ExternalControlPlugin', () => {
  it('registers an API object via registerAPI', async () => {
    const { api, registerAPI } = await mountComposerWithExternalControl()

    expect(registerAPI).toHaveBeenCalledTimes(1)
    expect(api).toBeTruthy()
    expect(typeof api.serialize).toBe('function')
    expect(typeof api.editorIsEmpty).toBe('function')
    expect(typeof api.focusEditor).toBe('function')
    expect(typeof api.blurEditor).toBe('function')
    expect(typeof api.insertParagraphAtTop).toBe('function')
    expect(typeof api.insertParagraphAtBottom).toBe('function')
    expect(typeof api.insertFiles).toBe('function')
    expect(typeof api.lastNodeIsDecorator).toBe('function')
  })

  it('serializes editor state', async () => {
    const { api } = await mountComposerWithExternalControl()

    const json = api.serialize()
    expect(JSON.parse(json)).toHaveProperty('root')
  })

  it('reports editorIsEmpty', async () => {
    const { api, kit } = await mountComposerWithExternalControl()

    expect(api.editorIsEmpty()).toBe(true)

    await updateEditor(kit.editor, () => {
      const paragraph = $createParagraphNode()
      paragraph.append($createTextNode('hello'))
      $getRoot().append(paragraph)
    })

    expect(api.editorIsEmpty()).toBe(false)
  })

  it('inserts paragraphs at top and bottom', async () => {
    const { api, kit } = await mountComposerWithExternalControl()

    api.insertParagraphAtTop()
    api.insertParagraphAtBottom()

    await tick()

    kit.editor.getEditorState().read(() => {
      expect($getRoot().getChildrenSize()).toBe(2)
    })
  })

  it('passes rootStart default selection to editor.focus for position top', async () => {
    const { api, kit } = await mountComposerWithExternalControl()

    const focusSpy = vi.spyOn(kit.editor, 'focus')

    api.focusEditor({ position: 'top' })
    expect(focusSpy).toHaveBeenCalledWith(expect.any(Function), { defaultSelection: 'rootStart' })

    focusSpy.mockClear()
    api.focusEditor({ position: 'bottom' })
    expect(focusSpy).toHaveBeenCalledWith(expect.any(Function), { defaultSelection: undefined })

    focusSpy.mockRestore()
  })

  it('reports lastNodeIsDecorator for decorator nodes', async () => {
    const { api, kit } = await mountComposerWithExternalControl()

    expect(api.lastNodeIsDecorator()).toBe(false)

    await updateEditor(kit.editor, () => {
      $getRoot().append($createHorizontalRuleNode())
    })

    expect(api.lastNodeIsDecorator()).toBe(true)
  })
})
