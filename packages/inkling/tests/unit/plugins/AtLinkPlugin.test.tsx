import type { CardConfig, ListOptionItem } from '@kobato/document/types/host-integration-config'
import type { ListOptionSection } from '@kobato/inkling/hooks/useSearchLinks'
import type { ReactElement } from 'react'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { AtLinkNode, AtLinkSearchNode } from '@kobato/document/nodes/base/nodes/at-link/index'
import { ZWNJNode } from '@kobato/document/nodes/base/nodes/zwnj/ZWNJNode'
import { AtLinkPlugin, InklingAtLinkPlugin } from '@kobato/inkling/plugins/AtLinkPlugin'
import { renderInComposer, type ComposerKit, type ComposerKitOptions } from '@kobato/inkling/tests/utils/composer-kit'
import { TEST_COMPOSER_NODES } from '@kobato/inkling/tests/utils/composer-nodes'
import { tick, updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import trackEvent from '@kobato/inkling/utils/analytics'
import { $isLinkNode } from '@lexical/link'
import { act } from '@testing-library/react'
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $nodesOfType,
  CONTROLLED_TEXT_INSERTION_COMMAND,
  type LexicalNode,
} from 'lexical'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@kobato/inkling/utils/analytics', async (importActual) => {
  const actual = await importActual<typeof import('@kobato/inkling/utils/analytics')>()
  return { ...actual, default: vi.fn() }
})

const NODES_WITHOUT_AT_LINK = TEST_COMPOSER_NODES.filter(
  (node) => node !== AtLinkNode && node !== AtLinkSearchNode && node !== ZWNJNode,
)

interface PopupProps {
  atLinkNode: LexicalNode
  isSearching?: boolean
  listOptions: ListOptionSection[]
  query?: string
  onSelect: (item?: ListOptionItem) => void
}

function popupProps(result: { current: unknown }): PopupProps | null {
  const portal = testFixture<ReactElement | null>(result.current)
  const popup = testFixture<{ children?: ReactElement } | undefined>(portal?.props)?.children
  return testFixture<PopupProps | undefined>(popup?.props) ?? null
}

describe('AtLinkPlugin', () => {
  async function mountAtLinkWrapper(
    searchLinks: NonNullable<CardConfig['searchLinks']> | undefined,
    nodes?: ComposerKitOptions['nodes'],
  ) {
    const kit = await renderInComposer({
      nodes,
      hostIntegration: searchLinks ? { cardConfig: { searchLinks } } : {},
    })
    return { kit, ...kit.renderHook(() => AtLinkPlugin()) }
  }

  async function mountInklingPlugin(
    searchLinks: NonNullable<CardConfig['searchLinks']>,
    siteUrl?: string,
  ): Promise<{ kit: ComposerKit } & { result: { current: ReactElement | null } }> {
    const kit = await renderInComposer()
    kit.editor.setEditable(false)
    const hook = kit.renderHook(() => InklingAtLinkPlugin({ searchLinks, siteUrl }))
    return { kit, result: hook.result }
  }

  async function actFlush() {
    await act(async () => {
      await tick()
    })
  }

  async function actUpdate(kit: ComposerKit, updateFn: () => void) {
    await act(async () => {
      await updateEditor(kit.editor, updateFn)
    })
    await actFlush()
  }

  async function actDispatch(kit: ComposerKit, ...args: Parameters<ComposerKit['editor']['dispatchCommand']>) {
    let result = false
    await act(async () => {
      result = kit.editor.dispatchCommand(...args)
    })
    await actFlush()
    return result
  }

  async function buildFocusedAtLink(kit: ComposerKit, query: string) {
    await actUpdate(kit, () => {
      const root = $getRoot()
      root.clear()
      const paragraph = $createParagraphNode()
      const text = $createTextNode('hello ')
      paragraph.append(text)
      root.append(paragraph)
      text.select(6, 6)
    })
    expect(await actDispatch(kit, CONTROLLED_TEXT_INSERTION_COMMAND, '@')).toBe(true)
    if (query) {
      await actUpdate(kit, () => {
        const searchNode = $nodesOfType(AtLinkNode)[0].getChildAtIndex(1)
        if (searchNode instanceof AtLinkSearchNode) {
          searchNode.setTextContent(query)
          searchNode.selectEnd()
        }
      })
    }
  }

  it('renders null when searchLinks is not provided', async () => {
    const { result } = await mountAtLinkWrapper(undefined)

    expect(result.current).toBeNull()
  })

  it('renders null when the at-link nodes are not registered', async () => {
    const { result } = await mountAtLinkWrapper(vi.fn(), NODES_WITHOUT_AT_LINK)

    expect(result.current).toBeNull()
  })

  it('renders the popup while an at-link is focused and closes it when the selection moves away', async () => {
    const { kit, result } = await mountInklingPlugin(vi.fn().mockResolvedValue([]))

    await actUpdate(kit, () => {
      const root = $getRoot()
      root.clear()
      const first = $createParagraphNode()
      first.append($createTextNode('hello'))
      const second = $createParagraphNode()
      root.append(first, second)
      second.select(0, 0)
    })
    expect(result.current).toBeNull()

    expect(await actDispatch(kit, CONTROLLED_TEXT_INSERTION_COMMAND, '@')).toBe(true)

    expect(result.current).not.toBeNull()
    expect(popupProps(result)?.query).toBe('')
    expect(popupProps(result)?.atLinkNode.getType()).toBe('at-link')

    await actUpdate(kit, () => {
      const first = $getRoot().getFirstChild()
      if ($isElementNode(first)) {
        first.select(0, 0)
      }
    })

    expect(result.current).toBeNull()
  })

  it('feeds the search results to the popup and commits the selected item as a link', async () => {
    const { kit, result } = await mountInklingPlugin(
      vi
        .fn()
        .mockResolvedValue([
          { label: 'Posts', items: [{ title: 'Emoji autocomplete', url: 'https://example.com/emoji' }] },
        ]),
      'https://example.com',
    )

    await buildFocusedAtLink(kit, 'Emo')
    await act(async () => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 200)
      })
    })

    const item = popupProps(result)
      ?.listOptions.flatMap((section) => section.items)
      .find((option) => option.value === 'https://example.com/emoji')
    expect(item).toBeDefined()
    expect(popupProps(result)?.query).toBe('Emo')

    await act(async () => {
      popupProps(result)?.onSelect(item)
    })
    await actFlush()

    kit.editor.getEditorState().read(() => {
      const paragraph = $getRoot().getFirstChild()
      const link = $isElementNode(paragraph) ? paragraph.getChildAtIndex(1) : null
      expect($isLinkNode(link)).toBe(true)
      if ($isLinkNode(link)) {
        expect(link.getURL()).toBe('https://example.com/emoji')
        expect(link.getTextContent()).toBe('Emoji autocomplete')
      }
      const selection = $getSelection()
      expect($isRangeSelection(selection) && selection.isCollapsed()).toBe(true)
    })
    expect(trackEvent).toHaveBeenCalledWith('Link dropdown: Internal link chosen', {
      context: 'at-link',
      fromLatest: false,
      isBookmark: false,
    })
    expect(result.current).toBeNull()
  })

  it('reverts to "@" + query text when the selection has no value', async () => {
    const { kit, result } = await mountInklingPlugin(vi.fn().mockResolvedValue([]))

    await buildFocusedAtLink(kit, 'zz-no-results')
    await act(async () => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 200)
      })
    })

    expect(popupProps(result)?.listOptions).toEqual([{ label: 'No results found', items: [] }])

    await act(async () => {
      popupProps(result)?.onSelect(undefined)
    })
    await actFlush()

    kit.editor.getEditorState().read(() => {
      const paragraph = $getRoot().getFirstChild()

      expect($isElementNode(paragraph) ? paragraph.getTextContent() : null).toBe('hello @zz-no-results')
    })
    expect(result.current).toBeNull()
  })
})
