import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { INSERT_HTML_COMMAND } from '@kobato/document/nodes/HtmlNode'
import { renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { tick, updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { act, screen, waitFor } from '@testing-library/react'
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $isElementNode,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_ENTER_COMMAND,
} from 'lexical'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

async function setupSlashPlugin(): Promise<{ kit: ComposerKit }> {
  const kit = await renderInComposer()
  const rootElement = kit.editor.getRootElement()
  rootElement?.focus()

  await updateEditor(kit.editor, () => {
    const paragraph = $createParagraphNode()
    paragraph.append($createTextNode(''))
    $getRoot().append(paragraph)
    paragraph.select()
  })

  function getAnchorNode(): Node | null {
    if (!rootElement) {
      return null
    }
    const textSpan = rootElement.querySelector('[data-lexical-text="true"]')
    if (textSpan?.firstChild) {
      return textSpan.firstChild
    }
    const paragraph = rootElement.querySelector('p')
    if (!paragraph) {
      return null
    }
    return document.createTextNode('')
  }

  vi.spyOn(window, 'getSelection').mockImplementation(() =>
    unsafeCast<Selection>({
      get anchorNode() {
        return getAnchorNode()
      },
      get focusNode() {
        return getAnchorNode()
      },
      anchorOffset: 0,
      focusOffset: 0,
      get isCollapsed() {
        return true
      },
      get rangeCount() {
        return 1
      },
      removeAllRanges: () => undefined,
      addRange: () => undefined,
      setBaseAndExtent: () => undefined,
      getRangeAt: () => unsafeCast<Range>({ getClientRects: () => [], getBoundingClientRect: () => ({}) }),
      toString: () => '',
    }),
  )

  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    bottom: 20,
    height: 20,
    left: 0,
    right: 100,
    top: 0,
    width: 100,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect)

  Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
    configurable: true,
    value: 0,
  })

  return { kit }
}

function selectedMenuIndex(): string | null | undefined {
  return document.querySelector('[data-inkling-cardmenu-selected="true"]')?.getAttribute('data-inkling-cardmenu-idx')
}

describe('SlashCardMenuPlugin', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('does not render the slash menu initially', async () => {
    await setupSlashPlugin()
    expect(document.querySelector('[data-inkling-slash-menu]')).not.toBeInTheDocument()
  })

  it('opens the slash menu when / is typed on an empty paragraph', async () => {
    await setupSlashPlugin()

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keypress', { key: '/', bubbles: true }))
    })

    await waitFor(() => {
      expect(document.querySelector('[data-inkling-slash-menu]')).toBeInTheDocument()
    })

    expect(document.querySelector('[data-inkling-card-menu]')).toBeInTheDocument()
    expect(screen.getByText('Image')).toBeInTheDocument()
  })

  it('filters the menu when typing a query', async () => {
    const { kit } = await setupSlashPlugin()

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keypress', { key: '/', bubbles: true }))
    })

    await act(async () => {
      await updateEditor(kit.editor, () => {
        const paragraph = $getRoot().getFirstChild()
        if ($isElementNode(paragraph)) {
          paragraph.clear()
          paragraph.append($createTextNode('/image'))
        }
      })
    })

    await waitFor(() => {
      expect(screen.getByText('Image')).toBeInTheDocument()
    })

    expect(screen.queryByText('HTML')).not.toBeInTheDocument()
  })

  it('dispatches the insert command when selecting an item from the menu', async () => {
    const { kit } = await setupSlashPlugin()
    const dispatchCommandSpy = vi.spyOn(kit.editor, 'dispatchCommand')

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keypress', { key: '/', bubbles: true }))
    })

    await act(async () => {
      await updateEditor(kit.editor, () => {
        const paragraph = $getRoot().getFirstChild()
        if ($isElementNode(paragraph)) {
          paragraph.clear()
          paragraph.append($createTextNode('/html'))
        }
      })
    })

    await waitFor(() => {
      expect(screen.getByText('HTML')).toBeInTheDocument()
    })

    await act(async () => {
      screen.getByText('HTML').click()
    })

    await waitFor(() => {
      expect(dispatchCommandSpy).toHaveBeenCalledWith(INSERT_HTML_COMMAND, expect.any(Object))
    })
  })

  it('inserts the selected item from the flat list when Enter is pressed', async () => {
    const { kit } = await setupSlashPlugin()
    const dispatchCommandSpy = vi.spyOn(kit.editor, 'dispatchCommand')

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keypress', { key: '/', bubbles: true }))
    })

    await act(async () => {
      await updateEditor(kit.editor, () => {
        const paragraph = $getRoot().getFirstChild()
        if ($isElementNode(paragraph)) {
          paragraph.clear()
          paragraph.append($createTextNode('/html'))
        }
      })
    })

    await waitFor(() => {
      expect(document.querySelector('[data-inkling-slash-menu]')).toBeInTheDocument()
    })

    await act(async () => {
      kit.editor.dispatchCommand(KEY_ENTER_COMMAND, new KeyboardEvent('keydown', { key: 'Enter' }))
    })

    await waitFor(() => {
      expect(dispatchCommandSpy).toHaveBeenCalledWith(INSERT_HTML_COMMAND, expect.any(Object))
    })

    await waitFor(() => {
      expect(document.querySelector('[data-inkling-slash-menu]')).not.toBeInTheDocument()
    })
  })

  it('moves the rendered selection on arrow keys and wraps around at both ends', async () => {
    const { kit } = await setupSlashPlugin()

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keypress', { key: '/', bubbles: true }))
    })

    await waitFor(() => {
      expect(document.querySelector('[data-inkling-slash-menu]')).toBeInTheDocument()
    })

    const itemCount = document.querySelectorAll('button[data-inkling-cardmenu-idx]').length
    expect(itemCount).toBeGreaterThan(1)
    expect(selectedMenuIndex()).toBe('0')

    await act(async () => {
      kit.editor.dispatchCommand(KEY_ARROW_DOWN_COMMAND, new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    })
    await waitFor(() => {
      expect(selectedMenuIndex()).toBe('1')
    })

    await act(async () => {
      for (let i = 0; i < itemCount - 1; i++) {
        kit.editor.dispatchCommand(KEY_ARROW_DOWN_COMMAND, new KeyboardEvent('keydown', { key: 'ArrowDown' }))
      }
    })
    await waitFor(() => {
      expect(selectedMenuIndex()).toBe('0')
    })

    await act(async () => {
      kit.editor.dispatchCommand(KEY_ARROW_UP_COMMAND, new KeyboardEvent('keydown', { key: 'ArrowUp' }))
    })
    await waitFor(() => {
      expect(selectedMenuIndex()).toBe(String(itemCount - 1))
    })
  })

  it('resets the keyboard selection to the first item when the query rebuilds the menu', async () => {
    const { kit } = await setupSlashPlugin()

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keypress', { key: '/', bubbles: true }))
    })

    await waitFor(() => {
      expect(document.querySelector('[data-inkling-slash-menu]')).toBeInTheDocument()
    })

    await act(async () => {
      kit.editor.dispatchCommand(KEY_ARROW_DOWN_COMMAND, new KeyboardEvent('keydown', { key: 'ArrowDown' }))
      kit.editor.dispatchCommand(KEY_ARROW_DOWN_COMMAND, new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    })
    await waitFor(() => {
      expect(selectedMenuIndex()).toBe('2')
    })

    await act(async () => {
      await tick()
      await updateEditor(kit.editor, () => {
        const paragraph = $getRoot().getFirstChild()
        if ($isElementNode(paragraph)) {
          paragraph.clear()
          paragraph.append($createTextNode('/image'))
        }
      })
    })

    await waitFor(() => {
      expect(screen.getByText('Image')).toBeInTheDocument()
      expect(selectedMenuIndex()).toBe('0')
    })
  })

  it('closes the slash menu when Escape is pressed', async () => {
    await setupSlashPlugin()

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keypress', { key: '/', bubbles: true }))
    })

    await waitFor(() => {
      expect(document.querySelector('[data-inkling-slash-menu]')).toBeInTheDocument()
    })

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })

    await waitFor(() => {
      expect(document.querySelector('[data-inkling-slash-menu]')).not.toBeInTheDocument()
    })
  })
})
