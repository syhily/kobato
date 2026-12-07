import type { FocusNextTarget } from '@kobato/inkling/plugins/InklingNestedEditorPlugin'
import type { ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import type { LexicalEditor } from 'lexical'

import BASIC_NODES from '@kobato/document/nodes/BasicNodes'
import InklingNestedEditor from '@kobato/inkling/components/InklingNestedEditor'
import { renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import { updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { act } from '@testing-library/react'
import { $createParagraphNode, $getRoot, createEditor, KEY_ENTER_COMMAND } from 'lexical'
import { describe, expect, it, vi } from 'vitest'

function createNestedEditor(): LexicalEditor {
  return createEditor({ namespace: 'nested-protocol', nodes: BASIC_NODES, onError: () => undefined })
}

async function mountNestedEditor(
  kit: ComposerKit,
  focusNext: FocusNextTarget | null,
  defaultInklingEnterBehaviour: boolean,
): Promise<LexicalEditor> {
  const nestedEditor = createNestedEditor()
  kit.render(
    <InklingNestedEditor
      defaultInklingEnterBehaviour={defaultInklingEnterBehaviour}
      focusNext={focusNext}
      initialEditor={nestedEditor}
    />,
  )
  await updateEditor(nestedEditor, () => {
    const paragraph = $createParagraphNode()
    $getRoot().append(paragraph)
    paragraph.select()
  })
  const rootElement = nestedEditor.getRootElement()
  if (!rootElement) {
    throw new Error('the nested editor root element did not mount')
  }
  rootElement.focus()
  return nestedEditor
}

describe('InklingNestedEditor protocol transport', () => {
  it('hands plain Enter to the declared focusNext target through the nested plugin list', async () => {
    const kit = await renderInComposer()
    const targetElement = document.createElement('button')
    const focusTargetElement = vi.spyOn(targetElement, 'focus')
    const runTargetFocus = vi.fn((continueFocus: () => void) => continueFocus())

    const nestedEditor = await mountNestedEditor(
      kit,
      { focus: runTargetFocus, getRootElement: () => targetElement },
      false,
    )

    act(() => {
      nestedEditor.dispatchCommand(KEY_ENTER_COMMAND, new KeyboardEvent('keydown', { key: 'Enter' }))
    })

    expect(runTargetFocus).toHaveBeenCalledTimes(1)
    expect(focusTargetElement).toHaveBeenCalledWith({ preventScroll: true })
    expect(nestedEditor.getEditorState().read(() => $getRoot().getChildrenSize())).toBe(1)
  })

  it('hands plain Enter to the parent editor when defaultInklingEnterBehaviour is declared', async () => {
    const kit = await renderInComposer()
    const parentDispatch = vi.spyOn(kit.editor, 'dispatchCommand')

    const nestedEditor = await mountNestedEditor(kit, null, true)

    act(() => {
      nestedEditor.dispatchCommand(KEY_ENTER_COMMAND, new KeyboardEvent('keydown', { key: 'Enter' }))
    })

    expect(parentDispatch).toHaveBeenCalledWith(KEY_ENTER_COMMAND, expect.objectContaining({ _fromNested: true }))
    expect(nestedEditor.getEditorState().read(() => $getRoot().getChildrenSize())).toBe(1)
  })
})
