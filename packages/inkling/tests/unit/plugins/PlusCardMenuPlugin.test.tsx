import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { INSERT_HTML_COMMAND } from '@kobato/document/nodes/HtmlNode'
import { InklingHostIntegrationProvider } from '@kobato/inkling/context/InklingHostIntegrationContext'
import DEFAULT_NODES from '@kobato/inkling/nodes/DefaultNodes'
import PlusCardMenuPlugin from '@kobato/inkling/plugins/PlusCardMenuPlugin'
import { mockComposerContext } from '@kobato/inkling/tests/utils/composer-context'
import { createHostIntegrationValue } from '@kobato/inkling/tests/utils/host-integration-context'
import { updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { act, render, screen, waitFor } from '@testing-library/react'
import { $createParagraphNode, $createTextNode, $getRoot, createEditor, type LexicalEditor } from 'lexical'
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@lexical/react/LexicalComposerContext', () => ({
  useLexicalComposerContext: vi.fn(),
}))

function createTestEditor(): LexicalEditor {
  return createEditor({
    namespace: 'test',
    nodes: DEFAULT_NODES,
    onError: () => undefined,
    theme: {},
  })
}

async function setupPlusPlugin() {
  const editor = createTestEditor()
  const rootElement = document.createElement('div')
  rootElement.setAttribute('contenteditable', 'true')
  document.body.appendChild(rootElement)
  editor.setRootElement(rootElement)

  let paragraphElement: Element | null = null

  await updateEditor(editor, () => {
    const paragraph = $createParagraphNode()
    paragraph.append($createTextNode(''))
    $getRoot().append(paragraph)
    paragraph.select()
  })

  paragraphElement = rootElement.querySelector('p')

  const contextValue = createHostIntegrationValue()

  mockComposerContext(editor)
  const dispatchCommandSpy = vi.spyOn(editor, 'dispatchCommand')

  render(
    <InklingHostIntegrationProvider value={contextValue}>
      <PlusCardMenuPlugin />
    </InklingHostIntegrationProvider>,
  )

  return { editor, rootElement, paragraphElement, dispatchCommandSpy }
}

function mockSelectionWithParagraph(paragraphElement: Element | null) {
  return vi.spyOn(window, 'getSelection').mockReturnValue(
    unsafeCast<Selection>({
      anchorNode: paragraphElement,
      anchorOffset: 0,
      focusNode: paragraphElement,
      focusOffset: 0,
      isCollapsed: true,
      rangeCount: 1,
      removeAllRanges: () => undefined,
      addRange: () => undefined,
      getRangeAt: () => unsafeCast<Range>({}),
      toString: () => '',
    }),
  )
}

describe('PlusCardMenuPlugin', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('does not render the plus button initially', async () => {
    await setupPlusPlugin()
    expect(document.querySelector('[data-inkling-plus-button]')).not.toBeInTheDocument()
  })

  it('shows the plus button when the cursor is on an empty paragraph', async () => {
    const { editor, paragraphElement } = await setupPlusPlugin()
    const selectionSpy = mockSelectionWithParagraph(paragraphElement)

    await act(async () => {
      await updateEditor(editor, () => undefined)
    })

    await waitFor(() => {
      expect(document.querySelector('[data-inkling-plus-button]')).toBeInTheDocument()
    })

    selectionSpy.mockRestore()
  })

  it('opens the card menu when the plus button is clicked', async () => {
    const { editor, paragraphElement } = await setupPlusPlugin()
    const selectionSpy = mockSelectionWithParagraph(paragraphElement)

    await act(async () => {
      await updateEditor(editor, () => undefined)
    })

    await waitFor(() => {
      expect(document.querySelector('[data-inkling-plus-button]')).toBeInTheDocument()
    })

    await act(async () => {
      screen.getByLabelText('Add a card').click()
    })

    await waitFor(() => {
      expect(document.querySelector('[data-inkling-plus-menu]')).toBeInTheDocument()
    })

    expect(document.querySelector('[data-inkling-card-menu]')).toBeInTheDocument()

    selectionSpy.mockRestore()
  })

  it('dispatches the insert command when selecting an item from the menu', async () => {
    const { editor, paragraphElement, dispatchCommandSpy } = await setupPlusPlugin()
    const selectionSpy = mockSelectionWithParagraph(paragraphElement)

    await act(async () => {
      await updateEditor(editor, () => undefined)
    })

    await waitFor(() => {
      expect(document.querySelector('[data-inkling-plus-button]')).toBeInTheDocument()
    })

    await act(async () => {
      screen.getByLabelText('Add a card').click()
    })

    await waitFor(() => {
      expect(screen.getByText('HTML')).toBeInTheDocument()
    })

    await act(async () => {
      screen.getByText('HTML').click()
    })

    await waitFor(() => {
      expect(dispatchCommandSpy).toHaveBeenCalledWith(INSERT_HTML_COMMAND, expect.any(Object))
    })

    selectionSpy.mockRestore()
  })
})
