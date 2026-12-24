import type { CardConfig } from '@kobato/document/types/host-integration-config'

import { HtmlNode } from '@kobato/document/nodes/HtmlNode'
import { EDIT_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

interface SelectionOptions {
  selected?: boolean
  editing?: boolean
}

async function mountHtmlCard(selection: SelectionOptions = {}, cardConfig: CardConfig = {}) {
  const kit = await renderInComposer({ hostIntegration: { cardConfig } })
  const nodeKey = await kit.addCard(() => new HtmlNode({ html: '<p>Hello</p>' }))
  if (selection.selected === false) {
    await kit.deselectCard(nodeKey)
  } else {
    await kit.selectCard(nodeKey, { editing: selection.editing })
  }
  return { kit, nodeKey }
}

describe('HtmlNodeComponent', () => {
  it('renders html and guards against a null node', async () => {
    await mountHtmlCard()

    expect(screen.getByText('Hello')).toBeTruthy()
  })

  describe('action toolbar', () => {
    function getToolbars() {
      return document.body.querySelectorAll('[data-inkling-card-toolbar="html"]')
    }

    it('hides the toolbar when the card is not selected', async () => {
      await mountHtmlCard({ selected: false })

      expect(getToolbars()).toHaveLength(0)
    })

    it('hides the toolbar while the card is editing', async () => {
      await mountHtmlCard({ selected: true, editing: true })

      expect(getToolbars()).toHaveLength(0)
    })

    it('renders the edit and snippet items when createSnippet is configured', async () => {
      await mountHtmlCard({ selected: true }, { createSnippet: vi.fn() })

      const toolbars = getToolbars()
      expect(toolbars).toHaveLength(1)
      const toolbar = toolbars[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(3)

      const labels = Array.from(toolbar.querySelectorAll('button')).map((button) => button.getAttribute('aria-label'))
      expect(labels).toEqual(['Edit', 'Save as snippet'])
      expect(toolbar.querySelectorAll('button svg')).toHaveLength(2)
      expect(screen.getByTestId('edit-html')).toBeTruthy()
      expect(screen.getByTestId('create-snippet')).toBeTruthy()
    })

    it('hides the snippet item and its separator when createSnippet is not configured', async () => {
      await mountHtmlCard({ selected: true })

      const toolbar = getToolbars()[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(1)
      expect(screen.queryByTestId('create-snippet')).toBeNull()
    })

    it('dispatches EDIT_CARD_COMMAND for the card when the edit item is clicked', async () => {
      const { kit, nodeKey } = await mountHtmlCard({ selected: true })
      const dispatchSpy = vi.spyOn(kit.editor, 'dispatchCommand')

      fireEvent.click(screen.getByTestId('edit-html'))

      expect(dispatchSpy).toHaveBeenCalledWith(EDIT_CARD_COMMAND, { cardKey: nodeKey })
    })

    it('swaps the menu toolbar for the snippet input when the snippet item is clicked', async () => {
      await mountHtmlCard({ selected: true }, { createSnippet: vi.fn() })

      fireEvent.click(screen.getByTestId('create-snippet'))

      const toolbars = getToolbars()
      expect(toolbars).toHaveLength(1)
      expect(toolbars[0].querySelector('ul')).toBeNull()
      expect(toolbars[0].querySelector('[data-testid="snippet-name"]')).toBeTruthy()
    })
  })
})
