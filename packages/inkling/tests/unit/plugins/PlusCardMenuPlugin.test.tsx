import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { INSERT_HTML_COMMAND } from '@kobato/document/nodes/HtmlNode'
import { renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { act, screen, waitFor } from '@testing-library/react'
import { $createParagraphNode, $createTextNode, $getRoot } from 'lexical'
import { beforeEach, describe, expect, it, vi } from 'vitest'

async function setupPlusPlugin(): Promise<{
  kit: ComposerKit
  paragraphElement: Element | null
}> {
  const kit = await renderInComposer()
  const rootElement = kit.editor.getRootElement()

  await updateEditor(kit.editor, () => {
    const paragraph = $createParagraphNode()
    paragraph.append($createTextNode(''))
    $getRoot().append(paragraph)
    paragraph.select()
  })

  const paragraphElement = rootElement?.querySelector('p') ?? null

  return { kit, paragraphElement }
}

function mockSelectionWithParagraph(paragraphElement: Element | null) {
  return vi.spyOn(window, 'getSelection').mockReturnValue(
    testFixture<Selection>({
      anchorNode: paragraphElement,
      anchorOffset: 0,
      focusNode: paragraphElement,
      focusOffset: 0,
      isCollapsed: true,
      rangeCount: 1,
      removeAllRanges: () => undefined,
      addRange: () => undefined,
      getRangeAt: () => testFixture<Range>({}),
      toString: () => '',
    }),
  )
}

describe('PlusCardMenuPlugin', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('does not render the plus button initially', async () => {
    await setupPlusPlugin()
    expect(document.querySelector('[data-inkling-plus-button]')).not.toBeInTheDocument()
  })

  it('shows the plus button when the cursor is on an empty paragraph', async () => {
    const { kit, paragraphElement } = await setupPlusPlugin()
    const selectionSpy = mockSelectionWithParagraph(paragraphElement)

    await act(async () => {
      await updateEditor(kit.editor, () => undefined)
    })

    await waitFor(() => {
      expect(document.querySelector('[data-inkling-plus-button]')).toBeInTheDocument()
    })

    selectionSpy.mockRestore()
  })

  it('opens the card menu when the plus button is clicked', async () => {
    const { kit, paragraphElement } = await setupPlusPlugin()
    const selectionSpy = mockSelectionWithParagraph(paragraphElement)

    await act(async () => {
      await updateEditor(kit.editor, () => undefined)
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
    const { kit, paragraphElement } = await setupPlusPlugin()
    const selectionSpy = mockSelectionWithParagraph(paragraphElement)
    const dispatchCommandSpy = vi.spyOn(kit.editor, 'dispatchCommand')

    await act(async () => {
      await updateEditor(kit.editor, () => undefined)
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
