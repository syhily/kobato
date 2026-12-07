import type { ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'

import { EmEnDashPlugin } from '@kobato/inkling/plugins/EmEnDashPlugin'
import { QUIET_PLUGINS, renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import { tick, updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { act } from '@testing-library/react'
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  CONTROLLED_TEXT_INSERTION_COMMAND,
  UNDO_COMMAND,
} from 'lexical'
import { describe, expect, it } from 'vitest'

function getEditorText(kit: ComposerKit): string {
  return kit.editor.getEditorState().read(() => $getRoot().getTextContent())
}

async function typeText(kit: ComposerKit, text: string): Promise<void> {
  for (const char of text) {
    await act(async () => {
      kit.editor.dispatchCommand(CONTROLLED_TEXT_INSERTION_COMMAND, char)
    })
    await tick()
  }
}

async function undo(kit: ComposerKit): Promise<void> {
  await act(async () => {
    kit.editor.dispatchCommand(UNDO_COMMAND, undefined)
  })
}

async function mountEmEnDash(): Promise<ComposerKit> {
  const kit = await renderInComposer({ nodes: [], barePlugins: QUIET_PLUGINS })

  await updateEditor(kit.editor, () => {
    const root = $getRoot()
    root.clear()
    const paragraph = $createParagraphNode()
    const text = $createTextNode('')
    paragraph.append(text)
    root.append(paragraph)
    text.select()
  })

  kit.renderHook(() => EmEnDashPlugin())
  await act(async () => undefined)
  return kit
}

describe('EmEnDashPlugin', () => {
  it('replaces three dashes with an em dash', async () => {
    const kit = await mountEmEnDash()

    await typeText(kit, '---')
    expect(getEditorText(kit)).toBe('—')
  })

  it('replaces two dashes followed by whitespace with an en dash', async () => {
    const kit = await mountEmEnDash()

    await typeText(kit, 'a-- ')
    expect(getEditorText(kit)).toBe('a– ')
  })

  it('undoes em dash replacement back to the original dashes', async () => {
    const kit = await mountEmEnDash()

    await typeText(kit, '---')
    expect(getEditorText(kit)).toBe('—')

    await undo(kit)
    expect(getEditorText(kit)).toBe('---')
  })

  it('undoes en dash replacement back to the original dashes and space', async () => {
    const kit = await mountEmEnDash()

    await typeText(kit, 'a-- ')
    expect(getEditorText(kit)).toBe('a– ')

    await undo(kit)
    expect(getEditorText(kit)).toBe('a-- ')
  })
})
