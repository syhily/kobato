import type { CardConfig } from '@kobato/document/types/host-integration-config'

import { ButtonNode } from '@kobato/document/nodes/ButtonNode'
import { CardActionToolbar, type CardToolbarItem } from '@kobato/inkling/components/ui/CardActionToolbar'
import { EDIT_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import { fireEvent, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

function getToolbars(host: HTMLElement, card = 'button') {
  return host.querySelectorAll(`[data-inkling-card-toolbar="${card}"]`)
}

interface ToolbarOptions {
  selected?: boolean
  editing?: boolean
  cardConfig?: CardConfig
  props?: Partial<Parameters<typeof CardActionToolbar>[0]>
}

const BUTTON_DATASET = {
  buttonText: 'Subscribe',
  buttonUrl: 'https://example.com',
  alignment: 'center',
} as const

async function renderToolbar({ selected = true, editing = false, cardConfig = {}, props = {} }: ToolbarOptions = {}) {
  const kit = await renderInComposer({ hostIntegration: { cardConfig } })
  const nodeKey = await kit.addCard(() => new ButtonNode({ ...BUTTON_DATASET }))
  if (selected) {
    await kit.selectCard(nodeKey, { editing })
  } else {
    await kit.deselectCard(nodeKey)
  }
  const host = kit.render(<CardActionToolbar nodeKey={nodeKey} {...props} />)
  return { kit, nodeKey, host }
}

describe('CardActionToolbar', () => {
  describe('visibility', () => {
    it('renders the menu toolbar with the card attribute when selected', async () => {
      const { host } = await renderToolbar()

      const toolbars = getToolbars(host)
      expect(toolbars).toHaveLength(1)
      expect(toolbars[0].querySelector('ul')).toBeTruthy()
    })

    it('hides the menu toolbar when the card is not selected', async () => {
      const { host } = await renderToolbar({ selected: false })

      expect(getToolbars(host)).toHaveLength(0)
    })

    it('hides the menu toolbar while editing by default', async () => {
      const { host } = await renderToolbar({ editing: true })

      expect(getToolbars(host)).toHaveLength(0)
    })

    it('keeps the menu toolbar while editing when hideWhileEditing is false', async () => {
      const { host } = await renderToolbar({
        editing: true,
        props: { hideWhileEditing: false },
      })

      expect(getToolbars(host)).toHaveLength(1)
    })

    it('hides the menu toolbar when visibleWhen is false', async () => {
      const { host } = await renderToolbar({ props: { visibleWhen: false } })

      expect(getToolbars(host)).toHaveLength(0)
    })
  })

  describe('default items', () => {
    it('renders edit, separator, and snippet items', async () => {
      const { host } = await renderToolbar({ cardConfig: { createSnippet: vi.fn() } })

      const toolbar = getToolbars(host)[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(3)
      const labels = Array.from(toolbar.querySelectorAll('button')).map((button) => button.getAttribute('aria-label'))
      expect(labels).toEqual(['Edit', 'Save as snippet'])
      expect(within(host).getByTestId('create-snippet')).toBeTruthy()
    })

    it('hides the snippet item and the default separator without createSnippet', async () => {
      const { host } = await renderToolbar()

      const toolbar = getToolbars(host)[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(1)
      expect(within(host).queryByTestId('create-snippet')).toBeNull()
    })

    it('passes the edit item dataTestId through', async () => {
      const { host } = await renderToolbar({ props: { items: [{ kind: 'edit', dataTestId: 'edit-test-card' }] } })

      expect(within(host).getByTestId('edit-test-card')).toBeTruthy()
    })

    it('dispatches EDIT_CARD_COMMAND for the card when the edit item is clicked', async () => {
      const { kit, nodeKey, host } = await renderToolbar()
      const dispatchSpy = vi.spyOn(kit.editor, 'dispatchCommand')

      fireEvent.click(within(host).getByRole('button', { name: 'Edit' }))

      expect(dispatchSpy).toHaveBeenCalledWith(EDIT_CARD_COMMAND, { cardKey: nodeKey })
    })
  })

  describe('snippet flow', () => {
    it('swaps the menu toolbar for the snippet input and back', async () => {
      const { host } = await renderToolbar({ cardConfig: { createSnippet: vi.fn() } })
      const scope = within(host)

      fireEvent.click(scope.getByTestId('create-snippet'))

      let toolbars = getToolbars(host)
      expect(toolbars).toHaveLength(1)
      expect(toolbars[0].querySelector('ul')).toBeNull()
      expect(toolbars[0].querySelector('[data-testid="snippet-name"]')).toBeTruthy()

      fireEvent.keyDown(scope.getByTestId('snippet-name'), { key: 'Escape' })

      toolbars = getToolbars(host)
      expect(toolbars).toHaveLength(1)
      expect(toolbars[0].querySelector('ul')).toBeTruthy()
    })
  })

  describe('custom items', () => {
    const addItem: CardToolbarItem = {
      kind: 'custom',
      icon: 'add',
      label: 'Add images',
      dataTestId: 'add-gallery-image',
      onClick: vi.fn(),
    }

    it('renders custom items with their handlers and active state', async () => {
      const onClick = vi.fn()
      const { host } = await renderToolbar({
        props: {
          items: [
            { kind: 'custom', icon: 'imgWide', label: 'Wide width', isActive: true, onClick },
            { kind: 'separator', hide: false },
            { kind: 'snippet' },
          ],
        },
        cardConfig: { createSnippet: vi.fn() },
      })

      const toolbar = getToolbars(host)[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(3)

      const wide = within(host).getByRole('button', { name: 'Wide width' })
      expect(wide.getAttribute('data-inkling-active')).toBe('true')

      fireEvent.click(wide)
      expect(onClick).toHaveBeenCalledTimes(1)
    })

    it('hides custom items flagged hide', async () => {
      const { host } = await renderToolbar({
        props: { items: [{ ...addItem, hide: true }, { kind: 'snippet' }] },
      })

      const toolbar = getToolbars(host)[0]
      expect(within(host).queryByTestId('add-gallery-image')).toBeNull()
      expect(toolbar.querySelectorAll('li')).toHaveLength(0)
    })

    it('honors an explicit separator hide over the createSnippet gate', async () => {
      const { host } = await renderToolbar({
        props: { items: [{ ...addItem }, { kind: 'separator', hide: false }, { kind: 'snippet' }] },
      })

      const toolbar = getToolbars(host)[0]
      expect(toolbar.querySelectorAll('li')).toHaveLength(2)
    })
  })
})
