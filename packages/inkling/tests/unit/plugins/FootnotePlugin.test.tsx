import type { FootnoteHandle } from '@kobato/inkling/plugins/behaviour/footnote-handle'

import DEFAULT_NODES from '@kobato/inkling/nodes/DefaultNodes'
import { createFootnoteHandle } from '@kobato/inkling/plugins/behaviour/footnote-handle'
import { $collectFootnoteSnapshot, registerFootnotes } from '@kobato/inkling/plugins/behaviour/footnotes'
import { QUIET_PLUGINS, renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { tick, updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { act } from '@testing-library/react'
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  CONTROLLED_TEXT_INSERTION_COMMAND,
  UNDO_COMMAND,
} from 'lexical'
import { afterEach, describe, expect, it, vi } from 'vitest'

describe('FootnotePlugin undo semantics', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  async function mountFootnotes(handle: FootnoteHandle): Promise<ComposerKit> {
    const kit = await renderInComposer({ nodes: DEFAULT_NODES, barePlugins: QUIET_PLUGINS })
    registerFootnotes(kit.editor, handle)
    await act(async () => undefined)
    return kit
  }

  async function setContent(kit: ComposerKit, text: string) {
    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      root.clear()
      const paragraph = $createParagraphNode()
      paragraph.append($createTextNode(text))
      root.append(paragraph)
      paragraph.selectEnd()
    })
  }

  async function typeText(kit: ComposerKit, text: string) {
    const typeChar = (char: string) =>
      act(async () => {
        kit.editor.dispatchCommand(CONTROLLED_TEXT_INSERTION_COMMAND, char)
      })
    for (const char of text) {
      await typeChar(char)
      await tick()
    }
  }

  function rootChildTypes(kit: ComposerKit): string[] {
    return kit.editor.getEditorState().read(() =>
      $getRoot()
        .getChildren()
        .map((node) => node.getType()),
    )
  }

  function footnoteCounts(kit: ComposerKit): { refs: number; definitions: number } {
    return kit.editor.getEditorState().read(() => {
      const snapshot = $collectFootnoteSnapshot()
      return { refs: snapshot.refs.length, definitions: snapshot.definitions.length }
    })
  }

  function firstParagraphText(kit: ComposerKit): string {
    return kit.editor.getEditorState().read(() => $getRoot().getFirstChild()?.getTextContent() ?? '')
  }

  it('reverts the whole `^ ` insertion with one undo (the insertion merges into the typing entry)', async () => {
    const kit = await mountFootnotes(createFootnoteHandle())
    await setContent(kit, 'hello')

    await typeText(kit, ' ^ ')

    expect(rootChildTypes(kit)).toEqual(['paragraph', 'footnotedefinition'])
    expect(footnoteCounts(kit)).toEqual({ refs: 1, definitions: 1 })
    expect(firstParagraphText(kit)).toBe('hello 1')

    await act(async () => {
      kit.editor.dispatchCommand(UNDO_COMMAND, undefined)
    })
    await tick()

    expect(rootChildTypes(kit)).toEqual(['paragraph'])
    expect(footnoteCounts(kit)).toEqual({ refs: 0, definitions: 0 })
    expect(firstParagraphText(kit)).toBe('hello')

    await tick()
    expect(footnoteCounts(kit)).toEqual({ refs: 0, definitions: 0 })
  })
})
