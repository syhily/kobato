import { $isAsideNode, AsideNode, $createAsideNode } from '@kobato/document/nodes/AsideNode'
import { createDocument } from '@kobato/inkling/tests/unit/nodes/base/test-helpers'
import { editorTest, updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { createHeadlessEditor } from '@lexical/headless'
import { $generateNodesFromDOM } from '@lexical/html'
import { $createParagraphNode, $createTextNode, $getRoot, type EditorConfig, type LexicalEditor } from 'lexical'
import { beforeEach, describe, expect, it } from 'vitest'

const editorNodes = [AsideNode]
const asideEditorConfig: EditorConfig = {
  namespace: 'test',
  theme: { aside: 'inkling-aside' },
}

describe('AsideNode', () => {
  let editor: LexicalEditor

  beforeEach(() => {
    editor = createHeadlessEditor({ nodes: editorNodes, onError: () => undefined })
  })

  it('matches node with $isAsideNode', async () => {
    await updateEditor(editor, () => {
      const asideNode = $createAsideNode()
      expect($isAsideNode(asideNode)).toBe(true)
    })
  })

  it('creates an aside DOM element with the theme class', async () => {
    await updateEditor(editor, () => {
      const asideNode = $createAsideNode()
      const element = asideNode.createDOM(asideEditorConfig)

      expect(element.tagName).toBe('ASIDE')
      expect(element.className).toBe('inkling-aside')
    })
  })

  it('inserts a new paragraph after the aside', async () => {
    await updateEditor(editor, () => {
      const asideNode = $createAsideNode()
      $getRoot().append(asideNode)

      const newBlock = asideNode.insertNewAfter()
      expect(newBlock.getType()).toBe('paragraph')
      expect(newBlock.getParent()).toBe($getRoot())
    })
  })

  it('collapses the aside into a paragraph containing its children', async () => {
    await updateEditor(editor, () => {
      const asideNode = $createAsideNode()
      const paragraph = $createParagraphNode()
      paragraph.append($createTextNode('Hello'))
      asideNode.append(paragraph)
      $getRoot().append(asideNode)

      const result = asideNode.collapseAtStart()
      expect(result).toBe(true)
      expect($isAsideNode($getRoot().getFirstChild())).toBe(false)
      expect($getRoot().getFirstChildOrThrow().getTextContent()).toBe('Hello')
    })
  })

  it('imports alternative blockquote markup in importDOM', () =>
    editorTest(
      () => editor,
      function () {
        const document = createDocument('<blockquote class="inkling-blockquote-alt">Hello</blockquote>')
        const nodes = $generateNodesFromDOM(editor, document)

        expect(nodes.length).toBe(1)
        expect(nodes[0]).toBeInstanceOf(AsideNode)
      },
    )())

  it('serializes type and version in exportJSON', () =>
    editorTest(
      () => editor,
      function () {
        const json = $createAsideNode().exportJSON()

        expect(json).toMatchObject({
          type: 'aside',
          version: 1,
        })
      },
    )())

  it('imports serialized aside nodes via importJSON', () => {
    const editorState = editor.parseEditorState(
      JSON.stringify({
        root: {
          children: [{ type: 'aside', version: 1, direction: null, format: '', indent: 0, children: [] }],
          direction: null,
          format: '',
          indent: 0,
          type: 'root',
          version: 1,
        },
      }),
    )
    editor.setEditorState(editorState)

    editor.getEditorState().read(() => {
      const [asideNode] = $getRoot().getChildren()
      expect(asideNode).toBeInstanceOf(AsideNode)
    })
  })

  it('returns child text content', () =>
    editorTest(
      () => editor,
      function () {
        const node = $createAsideNode()
        expect(node.getTextContent()).toBe('')

        const paragraph = $createParagraphNode()
        paragraph.append($createTextNode('Hello'))
        node.append(paragraph)

        expect(node.getTextContent()).toBe('Hello')
      },
    )())
})
