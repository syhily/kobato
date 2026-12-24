import type { CardConfig } from '@kobato/document/types/host-integration-config'

import { CodeBlockNode } from '@kobato/document/nodes/CodeBlockNode'
import { EDIT_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@kobato/inkling/components/ui/CardCaptionEditor', () => ({
  CardCaptionEditor: () => <div data-testid="card-caption-editor" />,
}))

interface SelectionOptions {
  selected?: boolean
  editing?: boolean
}

async function mountCodeBlockCard(
  { darkMode = false, cardConfig }: { darkMode?: boolean; cardConfig?: CardConfig } = {},
  selection: SelectionOptions = {},
) {
  const kit = await renderInComposer({ darkMode, hostIntegration: { cardConfig } })
  const nodeKey = await kit.addCard(() => new CodeBlockNode({ code: 'const a = 1', language: 'javascript' }))
  if (selection.selected === false) {
    await kit.deselectCard(nodeKey)
  } else {
    await kit.selectCard(nodeKey, { editing: selection.editing })
  }
  return { kit, nodeKey }
}

describe('CodeBlockNodeComponent', () => {
  it('dispatches EDIT_CARD_COMMAND when the toolbar Edit button is clicked', async () => {
    const { kit, nodeKey } = await mountCodeBlockCard()
    const dispatchSpy = vi.spyOn(kit.editor, 'dispatchCommand')

    fireEvent.click(screen.getByTestId('edit-code-block-card'))

    expect(dispatchSpy).toHaveBeenCalledWith(EDIT_CARD_COMMAND, { cardKey: nodeKey })
  })

  it('renders a dark preview when darkMode is enabled', async () => {
    await mountCodeBlockCard({ darkMode: true })

    expect(document.body.querySelector('pre')).toHaveClass('bg-grey-950')
  })

  it('renders a light preview when darkMode is disabled', async () => {
    await mountCodeBlockCard()

    expect(document.body.querySelector('pre')).toHaveClass('bg-grey-100')
  })

  describe('action toolbar', () => {
    function getToolbars() {
      return document.body.querySelectorAll('[data-inkling-card-toolbar="code-block"]')
    }

    it('hides the toolbar when the card is not selected', async () => {
      await mountCodeBlockCard({}, { selected: false })

      expect(getToolbars()).toHaveLength(0)
    })

    it('hides the toolbar while the card is editing', async () => {
      await mountCodeBlockCard({}, { selected: true, editing: true })

      expect(getToolbars()).toHaveLength(0)
    })

    it('renders edit, separator, and snippet items when selected', async () => {
      await mountCodeBlockCard({ cardConfig: { createSnippet: vi.fn() } })

      const toolbars = getToolbars()
      expect(toolbars).toHaveLength(1)
      const toolbar = toolbars[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(3)

      const labels = Array.from(toolbar.querySelectorAll('button')).map((button) => button.getAttribute('aria-label'))
      expect(labels).toEqual(['Edit', 'Save as snippet'])
      expect(toolbar.querySelectorAll('button svg')).toHaveLength(2)
      expect(screen.getByTestId('edit-code-block-card')).toBeTruthy()
      expect(screen.getByTestId('create-snippet')).toBeTruthy()
    })

    it('hides the snippet item and its separator when createSnippet is not configured', async () => {
      await mountCodeBlockCard()

      const toolbar = getToolbars()[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(1)
      expect(screen.getByTestId('edit-code-block-card')).toBeTruthy()
      expect(screen.queryByTestId('create-snippet')).toBeNull()
    })

    it('swaps the menu toolbar for the snippet input when the snippet item is clicked', async () => {
      await mountCodeBlockCard({ cardConfig: { createSnippet: vi.fn() } })

      fireEvent.click(screen.getByTestId('create-snippet'))

      const toolbars = getToolbars()
      expect(toolbars).toHaveLength(1)
      expect(toolbars[0].querySelector('ul')).toBeNull()
      expect(toolbars[0].querySelector('[data-testid="snippet-name"]')).toBeTruthy()
    })
  })
})
