import type { CardConfig } from '@kobato/document/types/host-integration-config'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { SnippetActionToolbar } from '@kobato/inkling/components/ui/SnippetActionToolbar'
import { renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import { updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { fireEvent, screen } from '@testing-library/react'
import { $createParagraphNode, $createTextNode, $getRoot } from 'lexical'
import { describe, expect, it, vi } from 'vitest'

async function renderToolbarWithSelection(cardConfig: CardConfig) {
  const kit = await renderInComposer({ hostIntegration: { cardConfig } })
  await updateEditor(kit.editor, () => {
    const root = $getRoot()
    root.clear()
    const paragraph = $createParagraphNode()
    const textNode = $createTextNode('hello snippet')
    paragraph.append(textNode)
    root.append(paragraph)
    textNode.select(0, 'hello snippet'.length)
  })
  return kit
}

describe('SnippetActionToolbar', () => {
  it('saves the current selection as a snippet', async () => {
    const createSnippet = vi.fn()
    const onClose = vi.fn()
    const kit = await renderToolbarWithSelection({ createSnippet, snippets: [] })
    kit.render(<SnippetActionToolbar onClose={onClose} />)

    fireEvent.change(screen.getByTestId('snippet-name'), { target: { value: 'My snippet' } })
    fireEvent.keyDown(screen.getByTestId('snippet-name'), { key: 'Enter' })

    expect(createSnippet).toHaveBeenCalledTimes(1)
    const { name, value } = testFixture<{ name: string; value: string }>(createSnippet.mock.calls[0][0])
    expect(name).toBe('My snippet')

    const parsed = testFixture<{ nodes: Array<{ type?: string; text?: string }> }>(JSON.parse(value))
    expect(parsed.nodes.length).toBeGreaterThan(0)
    expect(parsed.nodes.some((node) => node.text === 'hello snippet')).toBe(true)

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('does nothing when no snippet name is given', async () => {
    const createSnippet = vi.fn()
    const kit = await renderToolbarWithSelection({ createSnippet, snippets: [] })
    kit.render(<SnippetActionToolbar onClose={vi.fn()} />)

    fireEvent.keyDown(screen.getByTestId('snippet-name'), { key: 'Enter' })

    expect(createSnippet).not.toHaveBeenCalled()
  })

  it('closes without creating when createSnippet is not configured', async () => {
    const onClose = vi.fn()
    const kit = await renderToolbarWithSelection({})
    kit.render(<SnippetActionToolbar onClose={onClose} />)

    fireEvent.change(screen.getByTestId('snippet-name'), { target: { value: 'My snippet' } })
    fireEvent.keyDown(screen.getByTestId('snippet-name'), { key: 'Enter' })

    expect(onClose).not.toHaveBeenCalled()
  })
})
