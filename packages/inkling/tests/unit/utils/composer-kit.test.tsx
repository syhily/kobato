import type { InsertCardPayload } from '@kobato/inkling/plugins/behaviour/types'

import { resolveCardInsertCommand } from '@kobato/document/nodes/cards/card-commands'
import { HtmlNode } from '@kobato/document/nodes/HtmlNode'
import { INSERT_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { QUIET_PLUGINS, renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { act } from '@testing-library/react'
import { $createParagraphNode, $createTextNode, $getRoot, $isParagraphNode, COMMAND_PRIORITY_NORMAL } from 'lexical'
import { describe, expect, it, vi } from 'vitest'

describe('composer kit contract', () => {
  it('keeps QUIET_PLUGINS to the rich-text and history entries', () => {
    expect(QUIET_PLUGINS.map((entry) => entry.key)).toEqual(['rich-text', 'history'])
  })

  it('rejects option combinations the kit would silently ignore', async () => {
    await expect(renderInComposer({ plugins: QUIET_PLUGINS, barePlugins: QUIET_PLUGINS })).rejects.toThrow(
      'pass either plugins or barePlugins, not both',
    )
    await expect(renderInComposer({ barePlugins: QUIET_PLUGINS, registerAPI: () => undefined })).rejects.toThrow(
      'barePlugins owns the whole editor surface; registerAPI would be ignored',
    )
    await expect(renderInComposer({ plugins: QUIET_PLUGINS, registerAPI: () => undefined })).rejects.toThrow(
      'registerAPI is consumed only by the external-control core plugin, which plugins omits',
    )
  })

  it('dispatches the INSERT_CARD_COMMAND payload CardInsertPlugin produces: the card plus only the flags that are set, matching the real html insert producer', async () => {
    const kit = await renderInComposer()

    const recorder = vi.fn<(payload: InsertCardPayload) => boolean>(() => false)
    const remove = kit.editor.registerCommand(INSERT_CARD_COMMAND, recorder, COMMAND_PRIORITY_NORMAL)

    await kit.addCard(() => new HtmlNode({ html: '<p>Hello</p>' }))

    expect(recorder.mock.calls).toHaveLength(1)
    const plainPayload = recorder.mock.calls.at(-1)![0]
    expect(unsafeKeys(plainPayload)).toEqual(['cardNode'])

    await act(async () => {
      kit.editor.dispatchCommand(resolveCardInsertCommand('html'), { html: '<p>Produced</p>' })
    })

    expect(recorder.mock.calls).toHaveLength(2)
    const producerPayload = recorder.mock.calls.at(-1)![0]
    expect(unsafeKeys(producerPayload)).toEqual(['cardNode', 'openInEditMode'])
    expect(producerPayload.openInEditMode).toBe(true)

    await kit.addCard(() => new HtmlNode({ html: '<p>Again</p>' }), { openInEditMode: true })

    const kitPayload = recorder.mock.calls.at(-1)![0]
    expect(unsafeKeys(kitPayload)).toEqual(unsafeKeys(producerPayload))
    expect(kitPayload.openInEditMode).toBe(true)
    expect(kitPayload.cardNode.getType()).toBe(producerPayload.cardNode.getType())

    await kit.addCard(() => new HtmlNode({ html: '<p>Once more</p>' }), { openInEditMode: true, openPicker: true })

    const flaggedPayload = recorder.mock.calls.at(-1)![0]
    expect(unsafeKeys(flaggedPayload)).toEqual(['cardNode', 'openInEditMode', 'openPicker'])
    expect(flaggedPayload.openInEditMode).toBe(true)
    expect(flaggedPayload.openPicker).toBe(true)

    remove()
  })

  it('inserts the card at root level on an empty document', async () => {
    const kit = await renderInComposer()

    const nodeKey = await kit.addCard(() => new HtmlNode({ html: '<p>Hello</p>' }))

    kit.editor.getEditorState().read(() => {
      const root = $getRoot()
      const card = root.getChildren().find((node) => node.getKey() === nodeKey)
      expect(card).toBeDefined()
      expect(card?.getParent()?.getType()).toBe('root')
      expect(root.getChildren().map((node) => node.getType())).toEqual(['html', 'paragraph'])
    })
  })

  it('inserts the card at root level after a paragraph that has text, never inside the paragraph', async () => {
    const kit = await renderInComposer()

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      root.clear()
      const paragraph = $createParagraphNode()
      paragraph.append($createTextNode('intro text'))
      root.append(paragraph)
    })

    const nodeKey = await kit.addCard(() => new HtmlNode({ html: '<p>Hello</p>' }))

    kit.editor.getEditorState().read(() => {
      const root = $getRoot()
      const card = root.getChildren().find((node) => node.getKey() === nodeKey)
      expect(card).toBeDefined()
      expect(card?.getParent()?.getType()).toBe('root')
      expect(root.getChildren().map((node) => node.getType())).toEqual(['paragraph', 'html', 'paragraph'])
      const first = root.getFirstChild()
      expect($isParagraphNode(first)).toBe(true)
      expect(first?.getTextContent()).toBe('intro text')
    })
  })

  it('leaves the card selected through a further update after selectCard', async () => {
    const kit = await renderInComposer()
    const nodeKey = await kit.addCard(() => new HtmlNode({ html: '<p>Hello</p>' }))

    await kit.selectCard(nodeKey)
    expect(kit.cardSelectionStore.getState()).toEqual({ isEditingCard: false, selectedCardKey: nodeKey })

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      const paragraph = root.getChildAtIndex(1)
      if ($isParagraphNode(paragraph)) {
        paragraph.append($createTextNode('typed'))
      }
    })

    expect(kit.cardSelectionStore.getState()).toEqual({ isEditingCard: false, selectedCardKey: nodeKey })
  })

  it('leaves selectCard in the editing state for a card with edit mode', async () => {
    const kit = await renderInComposer()
    const nodeKey = await kit.addCard(() => new HtmlNode({ html: '<p>Hello</p>' }))

    await kit.selectCard(nodeKey, { editing: true })

    expect(kit.cardSelectionStore.getState()).toEqual({ isEditingCard: true, selectedCardKey: nodeKey })
  })

  it('keeps the store deselected across a further update after deselectCard — the caret move defeats the stale NodeSelection', async () => {
    const kit = await renderInComposer()
    const nodeKey = await kit.addCard(() => new HtmlNode({ html: '<p>Hello</p>' }))

    await kit.selectCard(nodeKey)
    await kit.deselectCard(nodeKey)
    expect(kit.cardSelectionStore.getState()).toEqual({ isEditingCard: false, selectedCardKey: null })

    await updateEditor(kit.editor, () => {
      const root = $getRoot()
      const paragraph = root.getChildAtIndex(1)
      if ($isParagraphNode(paragraph)) {
        paragraph.append($createTextNode('typed'))
      }
    })

    expect(kit.cardSelectionStore.getState()).toEqual({ isEditingCard: false, selectedCardKey: null })
  })

  it('removes an empty card on deselectCard, matching $deselectCard', async () => {
    const kit = await renderInComposer()
    const nodeKey = await kit.addCard(() => new HtmlNode({ html: '' }))

    await kit.deselectCard(nodeKey)

    kit.editor.getEditorState().read(() => {
      expect(
        $getRoot()
          .getChildren()
          .map((node) => node.getType()),
      ).toEqual(['paragraph'])
    })
    expect(kit.cardSelectionStore.getState()).toEqual({ isEditingCard: false, selectedCardKey: null })
  })

  it('throws from selectCard when the behaviour plugin is absent instead of faking a selection', async () => {
    const kit = await renderInComposer({ barePlugins: [] })
    const nodeKey = await updateEditorReturningKey(kit)

    await expect(kit.selectCard(nodeKey)).rejects.toThrow('select card command left selectedCardKey at null')
    expect(kit.cardSelectionStore.getState().selectedCardKey).toBeNull()
  })

  it('throws from deselectCard when the behaviour plugin is absent', async () => {
    const kit = await renderInComposer({ barePlugins: [] })
    const nodeKey = await updateEditorReturningKey(kit)
    kit.cardSelectionStore.setState({ selectedCardKey: nodeKey, isEditingCard: false })

    await expect(kit.deselectCard(nodeKey)).rejects.toThrow('deselect card command left selectedCardKey')
    expect(kit.cardSelectionStore.getState().selectedCardKey).toBe(nodeKey)
  })
})

function unsafeKeys(payload: InsertCardPayload): string[] {
  return Object.keys(payload)
}

async function updateEditorReturningKey(kit: ComposerKit): Promise<string> {
  let nodeKey = ''
  await updateEditor(kit.editor, () => {
    const node = new HtmlNode({ html: '<p>Hello</p>' })
    $getRoot().append(node)
    nodeKey = node.getKey()
  })
  return nodeKey
}
