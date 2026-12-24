import { CARD_DECLARATIONS } from '@kobato/document/nodes/cards/index'
import MINIMAL_NODES from '@kobato/document/nodes/MinimalNodes'
import { getCardToolbarLabel } from '@kobato/inkling/nodes/cards/card-facts'
import HeaderNodeComponent from '@kobato/inkling/nodes/header/HeaderNodeComponent'
import { $createHeaderNode } from '@kobato/inkling/nodes/HeaderNode'
import { renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import { fireEvent, within } from '@testing-library/react'
import { createEditor } from 'lexical'
import { describe, expect, it, vi } from 'vitest'

describe('card toolbar labels as a derived view over the declarations', () => {
  it('gives every declaration a non-empty toolbar label', () => {
    for (const declaration of CARD_DECLARATIONS) {
      expect(declaration.toolbarLabel).toBeTruthy()
      expect(getCardToolbarLabel(declaration.nodeType)).toBe(declaration.toolbarLabel)
    }
  })

  it('keeps the divergent labels as declaration data — they are e2e contracts, not node types', () => {
    expect(getCardToolbarLabel('codeblock')).toBe('code-block')
    expect(getCardToolbarLabel('file')).toBe('file-upload')
  })

  it('renders the declaration label on the card toolbars ("header", not "signup")', async () => {
    const kit = await renderInComposer({
      hostIntegration: {
        cardConfig: { createSnippet: vi.fn() },
        fileTypes: { image: { mimeTypes: ['image/png'] } },
      },
    })
    const nodeKey = await kit.addCard(() => $createHeaderNode({}))
    await kit.selectCard(nodeKey)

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
        headerTextEditor={createEditor({
          namespace: 'header-text',
          nodes: MINIMAL_NODES,
          onError: () => undefined,
        })}
        isSwapped={false}
        layout="regular"
        nodeKey={nodeKey}
        subheaderTextEditor={createEditor({
          namespace: 'subheader-text',
          nodes: MINIMAL_NODES,
          onError: () => undefined,
        })}
        textColor=""
      />,
    )
    const scope = within(host)

    expect(host.querySelectorAll('[data-inkling-card-toolbar="header"]')).toHaveLength(1)
    expect(host.querySelector('[data-inkling-card-toolbar="signup"]')).toBeNull()

    fireEvent.click(scope.getByTestId('create-snippet'))
    const toolbars = host.querySelectorAll('[data-inkling-card-toolbar="header"]')
    expect(toolbars).toHaveLength(1)
    expect(toolbars[0].querySelector('[data-testid="snippet-name"]')).toBeTruthy()
    expect(host.querySelector('[data-inkling-card-toolbar="signup"]')).toBeNull()
  })
})
