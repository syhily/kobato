import type { CardConfig } from '@kobato/document/types/host-integration-config'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { ButtonNode } from '@kobato/document/nodes/ButtonNode'
import { EDIT_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

class ResizeObserverMock {
  observe = vi.fn()
  unobserve = vi.fn()
  disconnect = vi.fn()
}

global.ResizeObserver = testFixture<typeof ResizeObserver>(ResizeObserverMock)

interface SelectionOptions {
  selected?: boolean
  editing?: boolean
}

interface ButtonDataset {
  buttonText?: string
  buttonUrl?: string
  alignment?: string
}

const BUTTON_DATASET: ButtonDataset = {
  buttonText: 'Subscribe',
  buttonUrl: 'https://example.com',
  alignment: 'center',
}

async function mountButtonCard(
  { dataset, cardConfig }: { dataset?: ButtonDataset; cardConfig?: CardConfig } = {},
  selection: SelectionOptions = {},
) {
  const kit = await renderInComposer({ hostIntegration: { cardConfig } })
  const nodeKey = await kit.addCard(() => new ButtonNode(dataset ?? BUTTON_DATASET))
  if (selection.selected === false) {
    await kit.deselectCard(nodeKey)
  } else {
    await kit.selectCard(nodeKey, { editing: selection.editing ?? true })
  }
  return { kit, nodeKey }
}

describe('ButtonNodeComponent', () => {
  it('renders with aligned button card props', async () => {
    await mountButtonCard()

    expect(screen.getByTestId('button-card')).toBeTruthy()
    expect(screen.getByTestId('button-card-btn').textContent).toBe('Subscribe')
  })

  it('dispatches EDIT_CARD_COMMAND when the toolbar edit button is clicked', async () => {
    const { kit, nodeKey } = await mountButtonCard({}, { editing: false })
    const dispatchSpy = vi.spyOn(kit.editor, 'dispatchCommand')

    fireEvent.click(screen.getByTestId('edit-button-card'))
    expect(dispatchSpy).toHaveBeenCalledWith(EDIT_CARD_COMMAND, { cardKey: nodeKey })
  })

  describe('action toolbar', () => {
    function getToolbars() {
      return document.body.querySelectorAll('[data-inkling-card-toolbar="button"]')
    }

    it('hides the toolbar when the card is not selected', async () => {
      await mountButtonCard({}, { selected: false, editing: false })

      expect(getToolbars()).toHaveLength(0)
    })

    it('hides the toolbar while the card is editing', async () => {
      await mountButtonCard({}, { selected: true, editing: true })

      expect(getToolbars()).toHaveLength(0)
    })

    it('renders edit, separator, and snippet items when selected', async () => {
      await mountButtonCard({ cardConfig: { createSnippet: vi.fn() } }, { selected: true, editing: false })

      const toolbars = getToolbars()
      expect(toolbars).toHaveLength(1)
      const toolbar = toolbars[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(3)

      const labels = Array.from(toolbar.querySelectorAll('button')).map((button) => button.getAttribute('aria-label'))
      expect(labels).toEqual(['Edit', 'Save as snippet'])
      expect(toolbar.querySelectorAll('button svg')).toHaveLength(2)
      expect(screen.getByTestId('edit-button-card')).toBeTruthy()
      expect(screen.getByTestId('create-snippet')).toBeTruthy()
    })

    it('hides the snippet item and its separator when createSnippet is not configured', async () => {
      await mountButtonCard({}, { selected: true, editing: false })

      const toolbar = getToolbars()[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(1)
      expect(screen.getByTestId('edit-button-card')).toBeTruthy()
      expect(screen.queryByTestId('create-snippet')).toBeNull()
    })

    it('swaps the menu toolbar for the snippet input when the snippet item is clicked', async () => {
      await mountButtonCard({ cardConfig: { createSnippet: vi.fn() } }, { selected: true, editing: false })

      fireEvent.click(screen.getByTestId('create-snippet'))

      const toolbars = getToolbars()
      expect(toolbars).toHaveLength(1)
      expect(toolbars[0].querySelector('ul')).toBeNull()
      expect(toolbars[0].querySelector('[data-testid="snippet-name"]')).toBeTruthy()
    })
  })
})
