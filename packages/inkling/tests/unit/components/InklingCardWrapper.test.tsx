import type { CardWidth } from '@kobato/document/nodes/base/utils/card-widths'
import type { CardConfig } from '@kobato/document/types/host-integration-config'

import { HtmlNode } from '@kobato/document/nodes/HtmlNode'
import InklingCardWrapper from '@kobato/inkling/components/InklingCardWrapper'
import { renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import { within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

async function renderWrapper({ cardConfig, select }: { cardConfig?: CardConfig; select?: boolean } = {}) {
  const kit = await renderInComposer({ hostIntegration: { cardConfig } })
  const nodeKey = await kit.addCard(() => new HtmlNode({ html: '<p>Hello</p>' }))
  if (select) {
    await kit.selectCard(nodeKey)
  } else {
    await kit.deselectCard(nodeKey)
  }
  const host = kit.render(
    <InklingCardWrapper nodeKey={nodeKey}>
      <div data-testid="card-content">card content</div>
    </InklingCardWrapper>,
  )
  return { host, nodeKey }
}

async function renderWrapperWithWidth(width: CardWidth) {
  const kit = await renderInComposer()
  const nodeKey = await kit.addCard(() => new HtmlNode({ html: '<p>Hello</p>' }))
  const render = (nextWidth: CardWidth) =>
    kit.render(
      <InklingCardWrapper nodeKey={nodeKey} width={nextWidth}>
        <div data-testid="card-content">card content</div>
      </InklingCardWrapper>,
    )
  const host = render(width)
  return { host, render }
}

describe('InklingCardWrapper', () => {
  it('renders children with the card type derived from the node', async () => {
    const { host } = await renderWrapper()
    const scope = within(host)
    const card = host.querySelector('[data-inkling-card="html"]')

    expect(scope.getByTestId('card-content')).toBeInTheDocument()
    expect(card).toBeInTheDocument()
    expect(card).toHaveAttribute('data-inkling-card-selected', 'false')
    expect(card).toHaveClass('z-10')
  })

  it('toggles the selected state with the card selection store', async () => {
    const { host } = await renderWrapper({ select: true })
    const card = host.querySelector('[data-inkling-card="html"]')

    expect(card).not.toBeNull()
    expect(card).toHaveAttribute('data-inkling-card-selected', 'true')
    expect(card).toHaveClass('z-20')
  })

  it('keys the decorator parent data attribute off the width prop', async () => {
    const { host, render } = await renderWrapperWithWidth('wide')
    expect(host).toHaveAttribute('data-inkling-card-width', 'wide')

    render('regular')
    expect(host).not.toHaveAttribute('data-inkling-card-width')

    render('wide')
    expect(host).toHaveAttribute('data-inkling-card-width', 'wide')
  })
})
