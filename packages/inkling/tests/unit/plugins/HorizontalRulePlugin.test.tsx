import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { $isHorizontalRuleNode, HorizontalRuleNode } from '@kobato/document/nodes/HorizontalRuleNode'
import { HorizontalRulePlugin } from '@kobato/inkling/plugins/HorizontalRulePlugin'
import { QUIET_PLUGINS, renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { tick, updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { act } from '@testing-library/react'
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isParagraphNode,
  $isRangeSelection,
  CONTROLLED_TEXT_INSERTION_COMMAND,
  UNDO_COMMAND,
} from 'lexical'
import { afterEach, describe, expect, it, vi } from 'vitest'

describe('HorizontalRulePlugin shortcut listener', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  function trackNativeSelection(kit: ComposerKit) {
    const editor = kit.editor
    let lastAnchorKey: string | null = null
    editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const selection = $getSelection()
        lastAnchorKey = $isRangeSelection(selection) ? selection.anchor.key : null
      })
    })
    vi.spyOn(window, 'getSelection').mockImplementation(() => {
      const dom = lastAnchorKey ? editor.getElementByKey(lastAnchorKey) : null
      return testFixture<Selection>({
        anchorNode: dom?.firstChild ?? null,
        setBaseAndExtent: () => undefined,
      })
    })
  }

  async function mountPlugin(): Promise<ComposerKit> {
    const kit = await renderInComposer({ nodes: [HorizontalRuleNode], barePlugins: QUIET_PLUGINS })
    trackNativeSelection(kit)
    kit.renderHook(() => HorizontalRulePlugin())
    await act(async () => undefined)
    return kit
  }

  async function setContent(kit: ComposerKit, texts: string[]): Promise<string[]> {
    const editor = kit.editor
    const keys: string[] = []
    await updateEditor(editor, () => {
      const root = $getRoot()
      root.clear()
      for (const text of texts) {
        const paragraph = $createParagraphNode()
        paragraph.append($createTextNode(text))
        root.append(paragraph)
        keys.push(paragraph.getKey())
      }
      const first = root.getFirstChild()
      if ($isParagraphNode(first)) {
        first.select()
      }
    })
    return keys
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

  function readSelectionAnchor(kit: ComposerKit, expectedTopLevelKey: string) {
    kit.editor.getEditorState().read(() => {
      const selection = $getSelection()
      expect($isRangeSelection(selection)).toBe(true)
      if (!$isRangeSelection(selection)) {
        throw new Error('Expected a range selection')
      }
      expect(selection.anchor.offset).toBe(0)
      expect(selection.anchor.getNode().getTopLevelElement()?.getKey()).toBe(expectedTopLevelKey)
    })
  }

  it('transforms a typed --- paragraph into an HR card when a next sibling exists', async () => {
    const kit = await mountPlugin()
    const [, afterKey] = await setContent(kit, ['', 'after'])

    await typeText(kit, '---')

    expect(rootChildTypes(kit)).toEqual(['horizontalrule', 'paragraph'])
    kit.editor.getEditorState().read(() => {
      const root = $getRoot()
      expect($isHorizontalRuleNode(root.getFirstChild())).toBe(true)
      const after = root.getChildAtIndex(1)
      expect($isParagraphNode(after)).toBe(true)
      expect(after?.getKey()).toBe(afterKey)
      expect(after?.getTextContent()).toBe('after')
    })
    readSelectionAnchor(kit, afterKey ?? '')
  })

  it('creates a fresh paragraph after the rule when the --- paragraph is the last block', async () => {
    const kit = await mountPlugin()
    const [paragraphKey] = await setContent(kit, [''])

    await typeText(kit, '---')

    expect(rootChildTypes(kit)).toEqual(['horizontalrule', 'paragraph'])
    kit.editor.getEditorState().read(() => {
      const root = $getRoot()
      const trailing = root.getChildAtIndex(1)
      expect($isParagraphNode(trailing)).toBe(true)
      expect(trailing?.getTextContent()).toBe('')
      expect(trailing?.getKey()).not.toBe(paragraphKey)
    })
    readSelectionAnchor(
      kit,
      kit.editor.getEditorState().read(() => $getRoot().getChildAtIndex(1)?.getKey() ?? ''),
    )
  })

  it.each(['***', '___'])('transforms a typed %s paragraph into an HR card', async (marker) => {
    const kit = await mountPlugin()
    await setContent(kit, [''])

    await typeText(kit, marker)

    expect(rootChildTypes(kit)).toEqual(['horizontalrule', 'paragraph'])
  })

  it('does not transform text that merely contains dashes (a---b)', async () => {
    const kit = await mountPlugin()
    await setContent(kit, [''])

    await typeText(kit, 'a---b')

    expect(rootChildTypes(kit)).toEqual(['paragraph'])
    expect(kit.editor.getEditorState().read(() => $getRoot().getTextContent())).toBe('a---b')
  })

  it('keeps the restored --- paragraph on undo of the HR creation (historic-tag gate)', async () => {
    const kit = await mountPlugin()
    await setContent(kit, [''])
    await typeText(kit, '---')
    expect(rootChildTypes(kit)).toEqual(['horizontalrule', 'paragraph'])

    await act(async () => {
      kit.editor.dispatchCommand(UNDO_COMMAND, undefined)
    })
    await tick()

    expect(rootChildTypes(kit)).toEqual(['paragraph'])
    expect(kit.editor.getEditorState().read(() => $getRoot().getTextContent())).toBe('---')
  })
})
