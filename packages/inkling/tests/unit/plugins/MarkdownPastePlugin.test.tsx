import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { $isCodeBlockNode, CodeBlockNode } from '@kobato/document/nodes/CodeBlockNode'
import { $isHorizontalRuleNode, HorizontalRuleNode } from '@kobato/document/nodes/HorizontalRuleNode'
import { PASTE_MARKDOWN_COMMAND } from '@kobato/inkling/plugins/behaviour/clipboard-protocol'
import { loadPasteDialectChunk } from '@kobato/inkling/plugins/behaviour/paste-dialect-chunk'
import { MarkdownPastePlugin } from '@kobato/inkling/plugins/MarkdownPastePlugin'
import { QUIET_PLUGINS, renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { $isHeadingNode, HeadingNode } from '@lexical/rich-text'
import { act } from '@testing-library/react'
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $isLineBreakNode,
  $isParagraphNode,
  $isTextNode,
} from 'lexical'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

class MockDataTransfer {
  private readonly data = new Map<string, string>()

  setData(format: string, value: string) {
    this.data.set(format, value)
  }

  getData(format: string) {
    return this.data.get(format) ?? ''
  }
}

const originalDataTransfer = globalThis.DataTransfer

async function pasteMarkdown(kit: ComposerKit, text: string, allowBr: boolean) {
  await act(async () => {
    kit.editor.dispatchCommand(PASTE_MARKDOWN_COMMAND, { text, allowBr })
  })
}

describe('MarkdownPastePlugin', () => {
  let kit: ComposerKit

  beforeEach(async () => {
    globalThis.DataTransfer = testFixture<typeof DataTransfer>(MockDataTransfer)

    await loadPasteDialectChunk()

    kit = await renderInComposer({
      nodes: [HeadingNode, CodeBlockNode, HorizontalRuleNode],
      barePlugins: QUIET_PLUGINS,
    })

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      root.clear()
      const paragraph = $createParagraphNode()
      const text = $createTextNode('')
      paragraph.append(text)
      root.append(paragraph)
      text.select()
    })

    kit.renderHook(() => MarkdownPastePlugin())
    await act(async () => undefined)
  })

  afterEach(() => {
    globalThis.DataTransfer = originalDataTransfer
  })

  it('converts pasted markdown into rich text (# Title becomes a heading)', async () => {
    await pasteMarkdown(kit, '# Title', false)

    kit.editor.getEditorState().read(() => {
      const heading = $getRoot().getFirstChild()
      expect($isHeadingNode(heading)).toBe(true)
      expect(heading?.getTextContent()).toBe('Title')
    })
  })

  it('inserts raw text without markdown conversion while shift is held', async () => {
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true }))
    })

    await pasteMarkdown(kit, '# Title', false)

    kit.editor.getEditorState().read(() => {
      const paragraph = $getRoot().getFirstChild()
      expect($isParagraphNode(paragraph)).toBe(true)
      expect(paragraph?.getTextContent()).toBe('# Title')
    })

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', shiftKey: false }))
    })
  })

  it('strips <br> tags from converted markdown when allowBr is false', async () => {
    await pasteMarkdown(kit, 'a  \nb', false)

    kit.editor.getEditorState().read(() => {
      const paragraph = $getRoot().getFirstChild()
      expect($isParagraphNode(paragraph)).toBe(true)
      expect($isParagraphNode(paragraph) && paragraph.getChildren().some((node) => $isLineBreakNode(node))).toBe(false)
    })
  })

  it('keeps <br> line breaks when allowBr is true', async () => {
    await pasteMarkdown(kit, 'a  \nb', true)

    kit.editor.getEditorState().read(() => {
      const paragraph = $getRoot().getFirstChild()
      expect($isParagraphNode(paragraph)).toBe(true)
      expect($isParagraphNode(paragraph) && paragraph.getChildren().some((node) => $isLineBreakNode(node))).toBe(true)
    })
  })

  describe('paste dialect coverage', () => {
    it('turns a pasted inkling:* card fence into a code block card, not the named card', async () => {
      const json = '{"url":"https://example.com","title":"Example"}'
      await pasteMarkdown(kit, '```inkling:bookmark\n' + json + '\n```', false)

      kit.editor.getEditorState().read(() => {
        const children = $getRoot().getChildren()
        expect(children).toHaveLength(1)

        const node = children[0]
        expect($isCodeBlockNode(node)).toBe(true)
        if ($isCodeBlockNode(node)) {
          expect(node.language).toBe('inkling:bookmark')
          expect(node.code).toBe(json + '\n')
        }
      })
    })

    it('converts ==marked== into highlight-formatted text', async () => {
      await pasteMarkdown(kit, '==marked==', false)

      kit.editor.getEditorState().read(() => {
        const paragraph = $getRoot().getFirstChild()
        expect($isParagraphNode(paragraph)).toBe(true)

        const text = $isParagraphNode(paragraph) ? paragraph.getFirstChild() : null
        expect($isTextNode(text)).toBe(true)
        if ($isTextNode(text)) {
          expect(text.getTextContent()).toBe('marked')
          expect(text.hasFormat('highlight')).toBe(true)
        }
      })
    })

    it('converts ~sub~ and ^sup^ into subscript- and superscript-formatted text', async () => {
      await pasteMarkdown(kit, '~sub~ and ^sup^', false)

      kit.editor.getEditorState().read(() => {
        const paragraph = $getRoot().getFirstChild()
        expect($isParagraphNode(paragraph)).toBe(true)
        if (!$isParagraphNode(paragraph)) {
          return
        }

        const [sub, between, sup] = paragraph.getChildren()
        expect($isTextNode(sub) && sub.hasFormat('subscript')).toBe(true)
        expect($isTextNode(between) && between.getTextContent()).toBe(' and ')
        expect($isTextNode(sup) && sup.hasFormat('superscript')).toBe(true)
      })
    })

    it('flattens a footnote into a superscript ref plus plain body text, links stripped', async () => {
      await pasteMarkdown(kit, 'Here is a note.[^1]\n\n[^1]: The footnote text.', false)

      kit.editor.getEditorState().read(() => {
        const children = $getRoot().getChildren()
        expect(children).toHaveLength(3)

        const lead = children[0]
        expect($isParagraphNode(lead)).toBe(true)
        if ($isParagraphNode(lead)) {
          const [plain, ref] = lead.getChildren()
          expect($isTextNode(plain) && plain.getTextContent()).toBe('Here is a note.')
          expect($isTextNode(ref) && ref.getTextContent()).toBe('[1]')
          expect($isTextNode(ref) && ref.hasFormat('superscript')).toBe(true)
        }

        expect($isHorizontalRuleNode(children[1])).toBe(true)

        const body = children[2]
        expect($isParagraphNode(body)).toBe(true)
        if ($isParagraphNode(body)) {
          expect(body.getTextContent()).toBe('The footnote text. ↩︎')
          const bodyText = body.getFirstChild()
          expect($isTextNode(bodyText) && bodyText.getFormat()).toBe(0)
        }
      })
    })
  })
})
