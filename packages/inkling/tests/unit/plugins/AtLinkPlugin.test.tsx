import type { CardConfig, ListOptionItem } from '@kobato/document/types/host-integration-config'
import type { ListOptionSection } from '@kobato/inkling/hooks/useSearchLinks'
import type { ReactNode, ReactElement } from 'react'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { AtLinkNode, AtLinkSearchNode } from '@kobato/document/nodes/base/nodes/at-link/index'
import { ZWNJNode } from '@kobato/document/nodes/base/nodes/zwnj/ZWNJNode'
import { InklingHostIntegrationProvider } from '@kobato/inkling/context/InklingHostIntegrationContext'
import { AtLinkPlugin, InklingAtLinkPlugin } from '@kobato/inkling/plugins/AtLinkPlugin'
import { mockComposerContext } from '@kobato/inkling/tests/utils/composer-context'
import { tick, updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import trackEvent from '@kobato/inkling/utils/analytics'
import { $isLinkNode, LinkNode } from '@lexical/link'
import { act, renderHook } from '@testing-library/react'
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $nodesOfType,
  CONTROLLED_TEXT_INSERTION_COMMAND,
  createEditor,
  type LexicalEditor,
  type LexicalNode,
} from 'lexical'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@lexical/react/LexicalComposerContext', () => ({
  useLexicalComposerContext: vi.fn(),
}))

vi.mock('@kobato/inkling/utils/analytics', () => ({
  default: vi.fn(),
}))

function createTestEditor() {
  return createEditor({
    namespace: 'test',
    nodes: [AtLinkNode, AtLinkSearchNode, ZWNJNode, LinkNode],
    theme: { atLink: 'at-link', atLinkIcon: 'at-link-icon', atLinkSearch: 'at-link-search' },
    onError: () => undefined,
  })
}

const atLinkContextValue = {
  fileUploader: { useFileUpload: () => ({ upload: vi.fn() }) },
  cardConfig: {},
  darkMode: false,
  enableMultiplayer: false,
  createWebsocketProvider: vi.fn(),
  onError: vi.fn(),
}

const searchLinksContextValue = {
  ...atLinkContextValue,
  cardConfig: { searchLinks: vi.fn() },
}

const contextWrapper = (value: typeof atLinkContextValue) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <InklingHostIntegrationProvider value={value}>{children}</InklingHostIntegrationProvider>
  }

interface PopupProps {
  atLinkNode: LexicalNode
  isSearching?: boolean
  listOptions: ListOptionSection[]
  query?: string
  onSelect: (item?: ListOptionItem) => void
}

function popupProps(result: { current: unknown }): PopupProps | null {
  const portal = unsafeCast<ReactElement | null>(result.current)
  const popup = unsafeCast<{ children?: ReactElement } | undefined>(portal?.props)?.children
  return unsafeCast<PopupProps | undefined>(popup?.props) ?? null
}

describe('AtLinkPlugin', () => {
  let editor: LexicalEditor
  let rootElement: HTMLDivElement

  function mountInklingPlugin(searchLinks: NonNullable<CardConfig['searchLinks']>, siteUrl?: string) {
    mockComposerContext(editor)
    editor.setRootElement(rootElement)
    editor.setEditable(false)
    return renderHook(() => InklingAtLinkPlugin({ searchLinks, siteUrl }))
  }

  async function actFlush() {
    await act(async () => {
      await tick()
    })
  }

  async function actUpdate(updateFn: () => void) {
    await act(async () => {
      await updateEditor(editor, updateFn)
    })
    await actFlush()
  }

  async function actDispatch(...args: Parameters<LexicalEditor['dispatchCommand']>) {
    let result = false
    await act(async () => {
      result = editor.dispatchCommand(...args)
    })
    await actFlush()
    return result
  }

  async function buildFocusedAtLink(query: string) {
    await actUpdate(() => {
      const root = $getRoot()
      root.clear()
      const paragraph = $createParagraphNode()
      const text = $createTextNode('hello ')
      paragraph.append(text)
      root.append(paragraph)
      text.select(6, 6)
    })
    expect(await actDispatch(CONTROLLED_TEXT_INSERTION_COMMAND, '@')).toBe(true)
    if (query) {
      await actUpdate(() => {
        const searchNode = $nodesOfType(AtLinkNode)[0].getChildAtIndex(1)
        if (searchNode instanceof AtLinkSearchNode) {
          searchNode.setTextContent(query)
          searchNode.selectEnd()
        }
      })
    }
  }

  beforeEach(() => {
    vi.clearAllMocks()
    editor = createTestEditor()
    rootElement = document.createElement('div')
    document.body.appendChild(rootElement)
    return () => {
      rootElement.remove()
    }
  })

  it('renders null when searchLinks is not provided', () => {
    mockComposerContext(editor)

    const { result } = renderHook(() => AtLinkPlugin(), {
      wrapper: contextWrapper(atLinkContextValue),
    })
    expect(result.current).toBeNull()
  })

  it('renders null when the at-link nodes are not registered', () => {
    const bareEditor = createEditor({ namespace: 'test', nodes: [], onError: () => undefined })
    mockComposerContext(bareEditor)

    const { result } = renderHook(() => AtLinkPlugin(), {
      wrapper: contextWrapper(searchLinksContextValue),
    })
    expect(result.current).toBeNull()
  })

  it('renders the popup while an at-link is focused and closes it when the selection moves away', async () => {
    const { result } = mountInklingPlugin(vi.fn().mockResolvedValue([]))

    await actUpdate(() => {
      const root = $getRoot()
      root.clear()
      const first = $createParagraphNode()
      first.append($createTextNode('hello'))
      const second = $createParagraphNode()
      root.append(first, second)
      second.select(0, 0)
    })
    expect(result.current).toBeNull()

    expect(await actDispatch(CONTROLLED_TEXT_INSERTION_COMMAND, '@')).toBe(true)

    expect(result.current).not.toBeNull()
    expect(popupProps(result)?.query).toBe('')
    expect(popupProps(result)?.atLinkNode.getType()).toBe('at-link')

    await actUpdate(() => {
      const first = $getRoot().getFirstChild()
      if ($isElementNode(first)) {
        first.select(0, 0)
      }
    })

    expect(result.current).toBeNull()
  })

  it('feeds the search results to the popup and commits the selected item as a link', async () => {
    const { result } = mountInklingPlugin(
      vi
        .fn()
        .mockResolvedValue([
          { label: 'Posts', items: [{ title: 'Emoji autocomplete', url: 'https://example.com/emoji' }] },
        ]),
      'https://example.com',
    )

    await buildFocusedAtLink('Emo')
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

    editor.getEditorState().read(() => {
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
    const { result } = mountInklingPlugin(vi.fn().mockResolvedValue([]))

    await buildFocusedAtLink('zz-no-results')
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

    editor.getEditorState().read(() => {
      const paragraph = $getRoot().getFirstChild()

      expect($isElementNode(paragraph) ? paragraph.getTextContent() : null).toBe('hello @zz-no-results')
    })
    expect(result.current).toBeNull()
  })
})
