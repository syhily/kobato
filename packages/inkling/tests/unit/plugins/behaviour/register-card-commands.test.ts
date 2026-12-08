import { $createMarkdownNode, MarkdownNode } from '@kobato/document/nodes/base/nodes/markdown/MarkdownNode'
import { HorizontalRuleNode } from '@kobato/document/nodes/HorizontalRuleNode'
import { type ImageNodeInstance, $createImageNode, ImageNode } from '@kobato/document/nodes/ImageNode'
import { createCardPickerStore } from '@kobato/inkling/plugins/behaviour/card-picker-store'
import {
  createCardSelectionStore,
  type CardSelectionStore,
} from '@kobato/inkling/plugins/behaviour/card-selection-store'
import {
  DELETE_CARD_COMMAND,
  DESELECT_CARD_COMMAND,
  INSERT_CARD_COMMAND,
  SELECT_CARD_COMMAND,
} from '@kobato/inkling/plugins/behaviour/commands'
import { registerCardCommands } from '@kobato/inkling/plugins/behaviour/register-card-commands'
import { registerCardSelection } from '@kobato/inkling/plugins/behaviour/register-card-selection'
import { updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import {
  $createParagraphNode,
  $createTextNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isNodeSelection,
  $isParagraphNode,
  createEditor,
  type LexicalEditor,
  type LexicalNodeConfig,
} from 'lexical'
import { beforeEach, describe, expect, it, vi } from 'vitest'

function createTestEditor(nodes: LexicalNodeConfig[] = []) {
  return createEditor({
    namespace: 'test',
    nodes: [ImageNode, HorizontalRuleNode, ...nodes],
    onError: () => undefined,
  })
}

describe('registerCardCommands', () => {
  let editor: LexicalEditor
  let store: CardSelectionStore

  beforeEach(() => {
    vi.clearAllMocks()
    editor = createTestEditor()
    store = createCardSelectionStore()
  })

  function register(deps: Partial<Parameters<typeof registerCardCommands>[1]> = {}) {
    return registerCardCommands(editor, {
      store,
      pickerStore: createCardPickerStore(),
      ...deps,
    })
  }

  it('INSERT_CARD_COMMAND inserts a card and updates selection state', async () => {
    register()

    let imageNode: ImageNodeInstance
    await updateEditor(editor, () => {
      const root = $getRoot()
      root.clear()
      const paragraph = $createParagraphNode()
      paragraph.append($createTextNode('hello'))
      root.append(paragraph)
      paragraph.select()

      imageNode = $createImageNode({ src: '/image.png' })

      const dispatched = editor.dispatchCommand(INSERT_CARD_COMMAND, { cardNode: imageNode })
      expect(dispatched).toBe(true)
    })

    expect(store.getState().selectedCardKey).toBe(imageNode!.getKey())

    editor.getEditorState().read(() => {
      const root = $getRoot()
      expect(root.getChildrenSize()).toBeGreaterThan(0)
    })
  })

  it('DELETE_CARD_COMMAND removes a card and preserves a paragraph', async () => {
    register()

    let cardKey = ''
    await updateEditor(editor, () => {
      const root = $getRoot()
      root.clear()
      const imageNode = $createImageNode({ src: '/image.png' })
      root.append(imageNode)
      cardKey = imageNode.getKey()
    })

    const dispatched = editor.dispatchCommand(DELETE_CARD_COMMAND, { cardKey: cardKey! })
    expect(dispatched).toBe(true)

    editor.getEditorState().read(() => {
      expect($getRoot().getChildrenSize()).toBeGreaterThan(0)
    })
  })

  it('SELECT_CARD_COMMAND selects a card by key', async () => {
    register()

    let cardKey = ''
    await updateEditor(editor, () => {
      const root = $getRoot()
      root.clear()
      const imageNode = $createImageNode({ src: '/image.png' })
      root.append(imageNode)
      cardKey = imageNode.getKey()
    })

    const dispatched = editor.dispatchCommand(SELECT_CARD_COMMAND, { cardKey: cardKey! })
    expect(dispatched).toBe(true)
    expect(store.getState().selectedCardKey).toBe(cardKey)
  })

  it('DESELECT_CARD_COMMAND clears the store and replaces a surviving card NodeSelection', async () => {
    register()

    let cardKey = ''
    await updateEditor(editor, () => {
      const root = $getRoot()
      root.clear()
      const imageNode = $createImageNode({ src: '/image.png' })
      root.append(imageNode)
      cardKey = imageNode.getKey()
    })

    await updateEditor(editor, () => {
      const dispatched = editor.dispatchCommand(SELECT_CARD_COMMAND, { cardKey: cardKey! })
      expect(dispatched).toBe(true)
    })
    expect(store.getState().selectedCardKey).toBe(cardKey)

    await updateEditor(editor, () => {
      const dispatched = editor.dispatchCommand(DESELECT_CARD_COMMAND, { cardKey: cardKey! })
      expect(dispatched).toBe(true)
    })

    expect(store.getState().selectedCardKey).toBeNull()

    editor.getEditorState().read(() => {
      const selection = $getSelection()
      expect($isNodeSelection(selection) && selection.has(cardKey!)).toBe(false)
    })
  })

  it('DESELECT_CARD_COMMAND still removes an empty card', async () => {
    editor = createTestEditor([MarkdownNode])
    register()

    let cardKey = ''
    await updateEditor(editor, () => {
      const root = $getRoot()
      root.clear()
      const markdownNode = $createMarkdownNode()
      root.append(markdownNode)
      cardKey = markdownNode.getKey()
    })

    await updateEditor(editor, () => {
      editor.dispatchCommand(SELECT_CARD_COMMAND, { cardKey: cardKey! })
    })

    await updateEditor(editor, () => {
      editor.dispatchCommand(DESELECT_CARD_COMMAND, { cardKey: cardKey! })
    })

    expect(store.getState().selectedCardKey).toBeNull()

    editor.getEditorState().read(() => {
      expect($getNodeByKey(cardKey!)).toBeNull()
      const root = $getRoot()
      expect(root.getChildrenSize()).toBe(1)
      expect($isParagraphNode(root.getFirstChild())).toBe(true)
    })
  })

  it('registerCardSelection does not re-select the card after DESELECT_CARD_COMMAND and a further update', async () => {
    register()
    const disposeCardSelection = registerCardSelection(editor, { store })

    let cardKey = ''
    await updateEditor(editor, () => {
      const root = $getRoot()
      root.clear()
      const imageNode = $createImageNode({ src: '/image.png' })
      root.append(imageNode)
      cardKey = imageNode.getKey()
    })

    await updateEditor(editor, () => {
      editor.dispatchCommand(SELECT_CARD_COMMAND, { cardKey: cardKey! })
    })
    expect(store.getState().selectedCardKey).toBe(cardKey)

    await updateEditor(editor, () => {
      editor.dispatchCommand(DESELECT_CARD_COMMAND, { cardKey: cardKey! })
    })

    await updateEditor(editor, () => {
      $getRoot().append($createParagraphNode())
    })

    expect(store.getState().selectedCardKey).toBeNull()

    disposeCardSelection()
  })
})
