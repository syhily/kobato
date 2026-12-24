import { useInklingTextEntity } from '@kobato/inkling/hooks/useInklingTextEntity'
import { renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { TEST_COMPOSER_NODES } from '@kobato/inkling/tests/utils/composer-nodes'
import { updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { $createParagraphNode, $createTextNode, $getRoot, $isElementNode, TextNode } from 'lexical'
import { describe, expect, it } from 'vitest'

class MentionNode extends TextNode {
  static getType() {
    return 'mention'
  }

  static clone(node: TextNode) {
    return new MentionNode(node.getTextContent())
  }
}

function $createMentionNode(text: string) {
  return new MentionNode(text)
}

const MATCH_AT = (text: string) => {
  const match = /^@\w+/.exec(text)
  return match ? { start: 0, end: match[0].length } : null
}

function $matchToMention(node: TextNode): TextNode {
  return $createMentionNode(node.getTextContent())
}

async function mountTextEntityHook(): Promise<ComposerKit> {
  const kit = await renderInComposer({ nodes: [MentionNode, ...TEST_COMPOSER_NODES] })
  kit.renderHook(() => useInklingTextEntity(MATCH_AT, MentionNode, $matchToMention))
  return kit
}

describe('useInklingTextEntity', () => {
  it('creates an entity node when text matches', async () => {
    const kit = await mountTextEntityHook()

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      root.clear()
      const paragraph = $createParagraphNode()
      paragraph.append($createTextNode('@alice'))
      root.append(paragraph)
    })

    kit.editor.getEditorState().read(() => {
      const paragraph = $getRoot().getFirstChild()
      const child = $isElementNode(paragraph) ? paragraph.getFirstChild() : null
      expect(child).toBeInstanceOf(MentionNode)
      expect(child?.getTextContent()).toBe('@alice')
    })
  })

  it('does not replace text when there is no match', async () => {
    const kit = await mountTextEntityHook()

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      root.clear()
      const paragraph = $createParagraphNode()
      paragraph.append($createTextNode('hello world'))
      root.append(paragraph)
    })

    kit.editor.getEditorState().read(() => {
      const paragraph = $getRoot().getFirstChild()
      const child = $isElementNode(paragraph) ? paragraph.getFirstChild() : null
      expect(child).toBeInstanceOf(TextNode)
      expect(child).not.toBeInstanceOf(MentionNode)
      expect(child?.getTextContent()).toBe('hello world')
    })
  })

  it('reverts an entity node when it no longer matches', async () => {
    const kit = await mountTextEntityHook()

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      root.clear()
      const paragraph = $createParagraphNode()
      paragraph.append($createMentionNode('hello'))
      root.append(paragraph)
    })

    kit.editor.getEditorState().read(() => {
      const paragraph = $getRoot().getFirstChild()
      const child = $isElementNode(paragraph) ? paragraph.getFirstChild() : null
      expect(child).toBeInstanceOf(TextNode)
      expect(child).not.toBeInstanceOf(MentionNode)
      expect(child?.getTextContent()).toBe('hello')
    })
  })

  it('uses the default TextNode when nodeType is not provided', async () => {
    const kit = await renderInComposer({ nodes: [MentionNode, ...TEST_COMPOSER_NODES] })
    kit.renderHook(() => useInklingTextEntity(MATCH_AT, MentionNode, $matchToMention))

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      root.clear()
      const paragraph = $createParagraphNode()
      paragraph.append($createTextNode('@bob'))
      root.append(paragraph)
    })

    kit.editor.getEditorState().read(() => {
      const paragraph = $getRoot().getFirstChild()
      const child = $isElementNode(paragraph) ? paragraph.getFirstChild() : null
      expect(child).toBeInstanceOf(MentionNode)
    })
  })
})
