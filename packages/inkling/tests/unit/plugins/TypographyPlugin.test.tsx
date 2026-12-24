import type { ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'

import { TypographyPlugin } from '@kobato/inkling/plugins/TypographyPlugin'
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
import { beforeEach, describe, expect, it, vi } from 'vitest'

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

describe('TypographyPlugin', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  async function mountTypography(): Promise<ComposerKit> {
    const kit = await renderInComposer({ barePlugins: QUIET_PLUGINS })

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      root.clear()
      const paragraph = $createParagraphNode()
      const text = $createTextNode('')
      paragraph.append(text)
      root.append(paragraph)
      text.select()
    })

    kit.renderHook(() => TypographyPlugin())
    await act(async () => undefined)
    return kit
  }

  it('replaces three dots with an ellipsis as they are typed', async () => {
    const kit = await mountTypography()

    await typeText(kit, '...')
    expect(getEditorText(kit)).toBe('…')
  })

  it('replaces a straight quote with a directional quote as it is typed', async () => {
    const kit = await mountTypography()

    await typeText(kit, '"a"')
    expect(getEditorText(kit)).toBe('“a”')
  })

  it('undoes the ellipsis replacement back to the original dots', async () => {
    const kit = await mountTypography()

    await typeText(kit, '...')
    expect(getEditorText(kit)).toBe('…')

    await undo(kit)
    expect(getEditorText(kit)).toBe('...')
  })

  it('undoes the smart-quote replacement back to the straight quote', async () => {
    const kit = await mountTypography()

    await typeText(kit, '"')
    expect(getEditorText(kit)).toBe('“')

    await undo(kit)
    expect(getEditorText(kit)).toBe('"')
  })

  it('does not rewrite text typed during IME composition', async () => {
    const kit = await mountTypography()
    const composing = vi.spyOn(kit.editor, 'isComposing').mockReturnValue(true)

    await typeText(kit, '"...')
    expect(getEditorText(kit)).toBe('"...')

    composing.mockRestore()

    await typeText(kit, 'x')
    expect(getEditorText(kit)).toBe('“…x')
  })

  it('leaves text typed after composition ends subject to replacement again', async () => {
    const kit = await mountTypography()
    const composing = vi.spyOn(kit.editor, 'isComposing').mockReturnValue(true)
    await typeText(kit, 'a')
    composing.mockRestore()

    await typeText(kit, '...')
    expect(getEditorText(kit)).toBe('a…')
  })
})
