import type { CardConfig } from '@kobato/document/types/host-integration-config'

import MINIMAL_NODES from '@kobato/document/nodes/MinimalNodes'
import HeaderNodeComponent from '@kobato/inkling/nodes/header/HeaderNodeComponent'
import { $createHeaderNode } from '@kobato/inkling/nodes/HeaderNode'
import { EDIT_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import { fireEvent, within } from '@testing-library/react'
import { createEditor } from 'lexical'
import { describe, expect, it, vi } from 'vitest'

function createHeaderTextEditor() {
  return createEditor({ namespace: 'header-text', nodes: MINIMAL_NODES, onError: () => undefined })
}

function createSubheaderTextEditor() {
  return createEditor({ namespace: 'subheader-text', nodes: MINIMAL_NODES, onError: () => undefined })
}

function getToolbars(host: HTMLElement) {
  return host.querySelectorAll('[data-inkling-card-toolbar="header"]')
}

describe('HeaderNodeComponent', () => {
  async function renderComponent(
    selection: { selected?: boolean; editing?: boolean } = {},
    cardConfig: CardConfig = {},
  ) {
    const kit = await renderInComposer({
      hostIntegration: {
        cardConfig,
        fileTypes: { image: { mimeTypes: ['image/png'] } },
      },
    })
    const nodeKey = await kit.addCard(() => $createHeaderNode({}))
    if (selection.selected === false) {
      await kit.deselectCard(nodeKey)
    } else {
      await kit.selectCard(nodeKey, { editing: selection.editing })
    }
    const host = kit.render(
      <HeaderNodeComponent
        alignment="left"
        backgroundColor="transparent"
        backgroundImageHeight={null}
        backgroundImageSrc=""
        backgroundImageWidth={null}
        backgroundSize=""
        buttonColor=""
        buttonEnabled={false}
        buttonText=""
        buttonTextColor=""
        buttonUrl=""
        headerTextEditor={createHeaderTextEditor()}
        isSwapped={false}
        layout="regular"
        nodeKey={nodeKey}
        subheaderTextEditor={createSubheaderTextEditor()}
        textColor=""
      />,
    )
    return { host, kit, nodeKey }
  }

  describe('action toolbar', () => {
    it('hides the toolbar when the card is not selected', async () => {
      const { host } = await renderComponent({ selected: false })

      expect(getToolbars(host)).toHaveLength(0)
    })

    it('hides the toolbar while the card is editing', async () => {
      const { host } = await renderComponent({ selected: true, editing: true })

      expect(getToolbars(host)).toHaveLength(0)
    })

    it('renders edit, separator, and snippet items when selected', async () => {
      const { host } = await renderComponent({ selected: true }, { createSnippet: vi.fn() })
      const scope = within(host)

      const toolbars = getToolbars(host)
      expect(toolbars).toHaveLength(1)
      const toolbar = toolbars[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(3)

      const labels = Array.from(toolbar.querySelectorAll('button')).map((button) => button.getAttribute('aria-label'))
      expect(labels).toEqual(['Edit', 'Save as snippet'])
      expect(toolbar.querySelectorAll('button svg')).toHaveLength(2)
      expect(scope.getByTestId('create-snippet')).toBeTruthy()
    })

    it('hides the snippet item and its separator when createSnippet is not configured', async () => {
      const { host } = await renderComponent({ selected: true })
      const scope = within(host)

      const toolbar = getToolbars(host)[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(1)
      expect(scope.queryByTestId('create-snippet')).toBeNull()
    })

    it('dispatches EDIT_CARD_COMMAND for the card when the edit item is clicked', async () => {
      const { kit, nodeKey, host } = await renderComponent({ selected: true })
      const dispatchSpy = vi.spyOn(kit.editor, 'dispatchCommand')

      fireEvent.click(within(host).getByRole('button', { name: 'Edit' }))

      expect(dispatchSpy).toHaveBeenCalledWith(EDIT_CARD_COMMAND, { cardKey: nodeKey })
    })

    it('swaps the menu toolbar for the snippet input when the snippet item is clicked', async () => {
      const { host } = await renderComponent({ selected: true }, { createSnippet: vi.fn() })

      fireEvent.click(within(host).getByTestId('create-snippet'))

      const toolbars = getToolbars(host)
      expect(toolbars).toHaveLength(1)
      expect(toolbars[0].querySelector('ul')).toBeNull()
      expect(toolbars[0].querySelector('[data-testid="snippet-name"]')).toBeTruthy()
    })
  })
})
