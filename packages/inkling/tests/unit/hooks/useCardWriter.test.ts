import { $isHtmlNode, HtmlNode } from '@kobato/document/nodes/HtmlNode'
import { $isImageNode } from '@kobato/document/nodes/ImageNode'
import { useCardWriter } from '@kobato/inkling/hooks/useCardWriter'
import { renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { act } from '@testing-library/react'
import { $getRoot, type LexicalNode } from 'lexical'
import { describe, expect, it, vi } from 'vitest'

async function mountCardWriter<T extends LexicalNode>(
  guard: (node: unknown) => node is T,
): Promise<{
  kit: ComposerKit
  nodeKey: string
  result: { current: (update: (node: T) => void, options?: { mergeHistory?: boolean }) => void }
}> {
  const kit = await renderInComposer()
  const nodeKey = await kit.addCard(() => new HtmlNode({ html: '<p>Hello</p>' }))
  const hook = kit.renderHook(() => useCardWriter(nodeKey, guard))
  return { kit, nodeKey, result: hook.result }
}

async function flushCommit() {
  await act(async () => undefined)
}

function readFirstHtml(kit: ComposerKit): string | null {
  return kit.editor.getEditorState().read(() => {
    const first = $getRoot().getFirstChildOrThrow()
    return $isHtmlNode(first) ? first.html : null
  })
}

describe('useCardWriter', () => {
  it('runs the mutator against the guarded node inside editor.update', async () => {
    const { kit, result } = await mountCardWriter($isHtmlNode)
    const updateSpy = vi.spyOn(kit.editor, 'update')

    result.current((node) => {
      node.html = '<p>changed</p>'
    })

    expect(updateSpy).toHaveBeenCalledTimes(1)
    await flushCommit()
    expect(readFirstHtml(kit)).toBe('<p>changed</p>')
  })

  it('no-ops when the guard does not match the node', async () => {
    const { kit, result } = await mountCardWriter($isImageNode)
    const mutator = vi.fn()

    result.current(mutator)

    await flushCommit()
    expect(mutator).not.toHaveBeenCalled()
    expect(readFirstHtml(kit)).toBe('<p>Hello</p>')
  })
})
