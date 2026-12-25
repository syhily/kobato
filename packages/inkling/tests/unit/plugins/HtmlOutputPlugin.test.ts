import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { $createHorizontalRuleNode } from '@kobato/document/nodes/HorizontalRuleNode'
import { HtmlOutputPlugin } from '@kobato/inkling/plugins/HtmlOutputPlugin'
import { renderInComposer, type ComposerKit, type ComposerRenderedHook } from '@kobato/inkling/tests/utils/composer-kit'
import { updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { act } from '@testing-library/react'
import { $createLineBreakNode, $createParagraphNode, $createTextNode, $getRoot } from 'lexical'
import { type ReactElement } from 'react'
import { describe, expect, it, vi } from 'vitest'

async function mountHtmlOutput(
  setHtml: (html: string) => void,
  options: { html?: string; debounceMs?: number } = {},
): Promise<{ hook: ComposerRenderedHook<ReactElement>; kit: ComposerKit }> {
  const kit = await renderInComposer()
  const hook = kit.renderHook(() => HtmlOutputPlugin({ html: options.html, setHtml, debounceMs: options.debounceMs }))
  return { hook, kit }
}

function triggerChange(hook: ComposerRenderedHook<ReactElement>): void {
  testFixture<{ props: { onChange: () => void } }>(hook.result.current).props.onChange()
}

describe('HtmlOutputPlugin', () => {
  it('calls setHtml with the generated HTML when the editor has text', async () => {
    const setHtml = vi.fn<(html: string) => void>()
    const { hook, kit } = await mountHtmlOutput(setHtml)

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      root.clear()
      root.append($createParagraphNode().append($createTextNode('hello')))
    })

    triggerChange(hook)

    expect(setHtml).toHaveBeenCalledWith(expect.stringContaining('hello'))
    expect(setHtml).not.toHaveBeenCalledWith('')
  })

  it('calls setHtml with an empty string when the editor is empty', async () => {
    const setHtml = vi.fn<(html: string) => void>()
    const { hook, kit } = await mountHtmlOutput(setHtml)

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      root.clear()
      root.append($createParagraphNode().append($createTextNode('remove me')))
    })

    await updateEditor(kit.editor, () => {
      $getRoot().clear()
    })

    triggerChange(hook)

    expect(setHtml).toHaveBeenLastCalledWith('')
  })

  it('calls setHtml with an empty string when the editor only contains an empty paragraph', async () => {
    const setHtml = vi.fn<(html: string) => void>()
    const { hook, kit } = await mountHtmlOutput(setHtml)

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      root.clear()
      root.append($createParagraphNode().append($createTextNode('remove me')))
    })

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      root.clear()
      root.append($createParagraphNode().append($createLineBreakNode()))
    })

    triggerChange(hook)

    expect(setHtml).toHaveBeenLastCalledWith('')
  })

  it('calls setHtml with the card markup when the document only contains a text-less card', async () => {
    const setHtml = vi.fn<(html: string) => void>()
    const { hook, kit } = await mountHtmlOutput(setHtml)

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      root.clear()
      root.append($createHorizontalRuleNode())
    })

    triggerChange(hook)

    expect(setHtml).toHaveBeenLastCalledWith('<hr>')
  })

  it('debounces rapid changes into a single setHtml call when debounceMs is set', async () => {
    const setHtml = vi.fn<(html: string) => void>()
    const { hook, kit } = await mountHtmlOutput(setHtml, { debounceMs: 100 })

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      root.clear()
      root.append($createParagraphNode().append($createTextNode('hello')))
    })

    vi.useFakeTimers()
    try {
      act(() => {
        triggerChange(hook)
        triggerChange(hook)
        triggerChange(hook)
      })

      expect(setHtml).not.toHaveBeenCalled()

      await act(async () => {
        vi.advanceTimersByTime(100)
      })

      expect(setHtml).toHaveBeenCalledTimes(1)
      expect(setHtml).toHaveBeenCalledWith(expect.stringContaining('hello'))
    } finally {
      vi.useRealTimers()
    }
  })
})
