import type { CardWidth } from '@kobato/document/nodes/base/utils/card-widths'
import type { CardConfig } from '@kobato/document/types/host-integration-config'

import { HtmlNode } from '@kobato/document/nodes/HtmlNode'
import InklingCardWrapper from '@kobato/inkling/components/InklingCardWrapper'
import { useCardSelectionStore } from '@kobato/inkling/context/CardSelectionStoreContext'
import { InklingHostIntegrationProvider } from '@kobato/inkling/context/InklingHostIntegrationContext'
import { createCardSelectionStoreWrapper } from '@kobato/inkling/tests/utils/card-selection-store'
import { mockComposerContext } from '@kobato/inkling/tests/utils/composer-context'
import { createHostIntegrationValue } from '@kobato/inkling/tests/utils/host-integration-context'
import { render, screen } from '@testing-library/react'
import { $getRoot, createEditor, type LexicalEditor, type NodeKey } from 'lexical'
import { useEffect } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@lexical/react/LexicalComposerContext', () => ({
  useLexicalComposerContext: vi.fn(),
}))

function createTestEditor(): LexicalEditor {
  return createEditor({ namespace: 'test', nodes: [HtmlNode], onError: () => undefined })
}

function addHtmlNode(editor: LexicalEditor, dataset: Record<string, unknown> = {}) {
  return new Promise<NodeKey>((resolve) => {
    editor.update(
      () => {
        $getRoot().append(new HtmlNode({ html: '<p>Hello</p>', ...dataset }))
      },
      { onUpdate: () => resolve(editor.getEditorState().read(() => $getRoot().getFirstChildOrThrow().getKey())) },
    )
  })
}

function SelectCard({ nodeKey }: { nodeKey: NodeKey }) {
  const store = useCardSelectionStore()
  useEffect(() => {
    store.setState({ selectedCardKey: nodeKey })
  }, [nodeKey, store])
  return null
}

function renderWrapper(nodeKey: NodeKey, { cardConfig, select }: { cardConfig?: CardConfig; select?: boolean } = {}) {
  const composerValue = createHostIntegrationValue({ cardConfig })
  const { wrapper: CardSelectionStoreProvider } = createCardSelectionStoreWrapper()
  return render(
    <InklingHostIntegrationProvider value={composerValue}>
      <CardSelectionStoreProvider>
        {select ? <SelectCard nodeKey={nodeKey} /> : null}
        <InklingCardWrapper nodeKey={nodeKey}>
          <div data-testid="card-content">card content</div>
        </InklingCardWrapper>
      </CardSelectionStoreProvider>
    </InklingHostIntegrationProvider>,
  )
}

function renderWrapperWithWidth(nodeKey: NodeKey, width: CardWidth) {
  const composerValue = createHostIntegrationValue()
  const { wrapper: CardSelectionStoreProvider } = createCardSelectionStoreWrapper()
  const tree = (nextWidth: CardWidth) => (
    <InklingHostIntegrationProvider value={composerValue}>
      <CardSelectionStoreProvider>
        <InklingCardWrapper nodeKey={nodeKey} width={nextWidth}>
          <div data-testid="card-content">card content</div>
        </InklingCardWrapper>
      </CardSelectionStoreProvider>
    </InklingHostIntegrationProvider>
  )
  const result = render(tree(width))
  return { ...result, rerenderWidth: (nextWidth: CardWidth) => result.rerender(tree(nextWidth)) }
}

describe('InklingCardWrapper', () => {
  let editor: LexicalEditor

  beforeEach(async () => {
    editor = createTestEditor()
    mockComposerContext(editor)
  })

  it('renders children with the card type derived from the node', async () => {
    const nodeKey = await addHtmlNode(editor)

    const { container } = renderWrapper(nodeKey)
    const card = container.querySelector('[data-inkling-card="html"]')

    expect(screen.getByTestId('card-content')).toBeInTheDocument()
    expect(card).toBeInTheDocument()
    expect(card).toHaveAttribute('data-inkling-card-selected', 'false')
    expect(card).toHaveClass('z-10')
  })

  it('toggles the selected state with the card selection store', async () => {
    const nodeKey = await addHtmlNode(editor)

    const { container } = renderWrapper(nodeKey, { select: true })
    const card = container.querySelector('[data-inkling-card="html"]')!

    expect(card).toHaveAttribute('data-inkling-card-selected', 'true')
    expect(card).toHaveClass('z-20')
  })

  it('keys the decorator parent data attribute off the width prop', async () => {
    const nodeKey = await addHtmlNode(editor)

    const { container, rerenderWidth } = renderWrapperWithWidth(nodeKey, 'wide')
    expect(container).toHaveAttribute('data-inkling-card-width', 'wide')

    rerenderWidth('regular')
    expect(container).not.toHaveAttribute('data-inkling-card-width')

    rerenderWidth('wide')
    expect(container).toHaveAttribute('data-inkling-card-width', 'wide')
  })
})
