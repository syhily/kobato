import { ExtendedTextNode } from '@kobato/document/nodes/base/nodes/ExtendedTextNode'
import { TKNode } from '@kobato/document/nodes/base/nodes/TKNode'
import CardContext, { type CardContextValue } from '@kobato/inkling/context/CardContext'
import { useInklingTextEntity } from '@kobato/inkling/hooks/useInklingTextEntity'
import { getTKMatch } from '@kobato/inkling/plugins/behaviour/tk-matcher'
import TKPlugin from '@kobato/inkling/plugins/TKPlugin'
import { renderInComposer, type ComposerKit, type ComposerKitOptions } from '@kobato/inkling/tests/utils/composer-kit'
import { TEST_COMPOSER_NODES } from '@kobato/inkling/tests/utils/composer-nodes'
import { updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { screen, within } from '@testing-library/react'
import { $createParagraphNode, $createTextNode, $getRoot } from 'lexical'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@kobato/inkling/hooks/useInklingTextEntity', () => ({
  useInklingTextEntity: vi.fn(),
}))

const NODES_WITHOUT_TK = TEST_COMPOSER_NODES.filter((node) => node !== TKNode)

function createCardContextValue(overrides: Partial<CardContextValue> = {}): CardContextValue {
  return {
    captionHasFocus: false,
    nodeKey: undefined,
    setCaptionHasFocus: vi.fn(),
    ...overrides,
  }
}

async function openComposer(options?: ComposerKitOptions) {
  return renderInComposer(options)
}

function mountTKPlugin(kit: ComposerKit, cardValue: CardContextValue) {
  return kit.render(
    <CardContext.Provider value={cardValue}>
      <TKPlugin />
    </CardContext.Provider>,
  )
}

async function renderTKPlugin(cardValue: CardContextValue) {
  const kit = await openComposer()
  const host = mountTKPlugin(kit, cardValue)
  return { host, kit }
}

describe('TKPlugin', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('throws when TKNode is not registered', async () => {
    const kit = await openComposer({ nodes: NODES_WITHOUT_TK })
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    const cardValue = createCardContextValue()
    expect(() => {
      kit.render(
        <CardContext.Provider value={cardValue}>
          <TKPlugin />
        </CardContext.Provider>,
      )
    }).toThrow('TKPlugin: TKNode not registered on editor')

    consoleError.mockRestore()
    kit.unmount()
  })

  it('returns null when in nested editor', async () => {
    const kit = await openComposer()

    let paragraphKey = ''
    await updateEditor(kit.editor, () => {
      const paragraph = $createParagraphNode()
      paragraphKey = paragraph.getKey()
      $getRoot().append(paragraph)
    })

    kit.tkHandle.setState({
      tkNodeMap: {
        [paragraphKey]: ['tk-1'],
      },
      tkCount: 1,
    })

    const host = mountTKPlugin(kit, createCardContextValue({ nodeKey: 'card-1' }))

    expect(within(host).queryByTestId('tk-indicator')).toBeNull()
  })

  it('returns null when editor has no root parent', async () => {
    const kit = await openComposer()

    kit.editor.setRootElement(null)
    const hook = kit.renderHook(() => TKPlugin())

    expect(hook.result.current).toBeNull()
  })

  it('renders TK indicators for top-level editor', async () => {
    const kit = await openComposer()

    const paragraph = document.createElement('p')
    paragraph.setAttribute('data-lexical-decorator', 'true')
    document.body.appendChild(paragraph)

    kit.tkHandle.setState({
      tkNodeMap: {
        'paragraph-key': ['tk-1', 'tk-2'],
      },
      tkCount: 2,
    })

    vi.spyOn(kit.editor, 'getElementByKey').mockImplementation((key: string) => {
      if (key === 'paragraph-key') {
        return paragraph
      }
      return null
    })

    const cardValue = createCardContextValue()
    mountTKPlugin(kit, cardValue)

    expect(screen.getAllByTestId('tk-indicator')).toHaveLength(1)
  })

  it('does not render indicator when parent container is missing', async () => {
    const kit = await openComposer()

    kit.tkHandle.setState({
      tkNodeMap: {
        'missing-key': ['tk-1'],
      },
      tkCount: 1,
    })

    vi.spyOn(kit.editor, 'getElementByKey').mockReturnValue(null)

    const cardValue = createCardContextValue()
    const host = mountTKPlugin(kit, cardValue)

    expect(within(host).queryByTestId('tk-indicator')).toBeNull()
  })

  it('removes editor on unmount', async () => {
    const { kit } = await renderTKPlugin(createCardContextValue())
    const removeEditor = vi.spyOn(kit.tkHandle, 'removeEditor')

    kit.unmount()
    expect(removeEditor).toHaveBeenCalledWith(kit.editor.getKey())
  })

  it('wires the real TK matcher and node classes into useInklingTextEntity', async () => {
    await renderTKPlugin(createCardContextValue())

    const [getMatch, targetNode, createNode, nodeType] = vi.mocked(useInklingTextEntity).mock.calls[0]
    expect(getMatch).toBe(getTKMatch)
    expect(targetNode).toBe(TKNode)
    expect(createNode).toBeInstanceOf(Function)
    expect(nodeType).toBe(ExtendedTextNode)
  })

  it('the createTKNode passed to the hook builds a TKNode with the text content', async () => {
    const { kit } = await renderTKPlugin(createCardContextValue())

    const [, , createTKNode] = vi.mocked(useInklingTextEntity).mock.calls[0]

    let isTKNode = false
    let textContent = ''
    await updateEditor(kit.editor, () => {
      const tkNode = createTKNode($createTextNode('TK test'))
      isTKNode = tkNode instanceof TKNode
      textContent = tkNode.getTextContent()
    })

    expect(isTKNode).toBe(true)
    expect(textContent).toBe('TK test')
  })
})
