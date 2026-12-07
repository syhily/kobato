import type { InklingLabelsInput } from '@kobato/inkling/labels/inkling-labels'

import { useCardMenu } from '@kobato/inkling/hooks/useCardMenu'
import { renderInComposer, type ComposerKitOptions } from '@kobato/inkling/tests/utils/composer-kit'
import { TEST_COMPOSER_NODES } from '@kobato/inkling/tests/utils/composer-nodes'
import { tick, updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { act } from '@testing-library/react'
import { $createParagraphNode, $createTextNode, $getRoot, createCommand } from 'lexical'
import { describe, expect, it, vi } from 'vitest'

const INSERT_TEST_COMMAND = createCommand('INSERT_TEST_COMMAND')

const NODES_WITHOUT_TABLE_FAMILY = TEST_COMPOSER_NODES.filter(
  (entry) => typeof entry !== 'function' || !['table', 'tablerow', 'tablecell'].includes(entry.getType()),
)

async function openMenuComposer(labels?: InklingLabelsInput, nodes?: ComposerKitOptions['nodes']) {
  return renderInComposer(labels ? { composer: { labels }, nodes } : { nodes })
}

describe('useCardMenu', () => {
  it('builds the card menu from the registered card nodes as a flat list', async () => {
    const kit = await openMenuComposer()
    const { result } = kit.renderHook(() => useCardMenu(kit.editor))

    expect(result.current.cardMenu.items.length).toBeGreaterThan(0)
    expect(result.current.cardMenu.maxItemIndex).toBe(result.current.cardMenu.items.length - 1)
    expect(result.current.cardMenu.items.map((item) => item.label)).toContain('HTML')

    expect(result.current.cardMenu.items).toEqual(result.current.cardMenu.sections.flatMap((section) => section.items))
  })

  it('filters the flat list by query', async () => {
    const kit = await openMenuComposer()
    const { result } = kit.renderHook(() => useCardMenu(kit.editor, 'html'))

    expect(result.current.cardMenu.items.map((item) => item.label)).toEqual(['HTML'])
  })

  it('adds the Table pseudo entry when the editor registers the table family', async () => {
    const kit = await openMenuComposer()
    const { result } = kit.renderHook(() => useCardMenu(kit.editor, 'table'))

    expect(result.current.cardMenu.items.map((item) => item.label)).toEqual(['Table'])
  })

  it('omits the Table entry when the table family is not registered', async () => {
    const kit = await openMenuComposer(undefined, NODES_WITHOUT_TABLE_FAMILY)
    const { result } = kit.renderHook(() => useCardMenu(kit.editor, 'table'))

    expect(result.current.cardMenu.items.map((item) => item.label)).toEqual([])
  })

  it('resolves menu labels, descs, and section names through the labels table', async () => {
    const kit = await openMenuComposer({
      'menu.html.label': '网页',
      'menu.html.desc': '插入 HTML 卡片',
      'menu.section.primary': '主要',
    })
    const { result } = kit.renderHook(() => useCardMenu(kit.editor, 'html'))

    expect(result.current.cardMenu.items.map((item) => item.label)).toEqual(['网页'])
    expect(result.current.cardMenu.items[0].desc).toBe('插入 HTML 卡片')
    expect(result.current.cardMenu.sections[0].label).toBe('主要')
  })

  it('keeps the declared aliases for query matching under a labels override', async () => {
    const kit = await openMenuComposer({ 'menu.html.label': '网页' })
    const { result } = kit.renderHook(() => useCardMenu(kit.editor, 'html'))

    expect(result.current.cardMenu.items.map((item) => item.label)).toEqual(['网页'])
  })

  it('dispatches the insert command with the resolved insertParams as dataset', async () => {
    const kit = await openMenuComposer()
    const dispatchCommandSpy = vi.spyOn(kit.editor, 'dispatchCommand')
    const { result } = kit.renderHook(() => useCardMenu(kit.editor))

    act(() => {
      result.current.insert(INSERT_TEST_COMMAND, { insertParams: { html: '<p>x</p>' } })
    })

    expect(dispatchCommandSpy).toHaveBeenCalledWith(INSERT_TEST_COMMAND, { html: '<p>x</p>' })
  })

  it('merges typed command params into the dataset under the item queryParams keys', async () => {
    const kit = await openMenuComposer()
    const dispatchCommandSpy = vi.spyOn(kit.editor, 'dispatchCommand')
    const { result } = kit.renderHook(() => useCardMenu(kit.editor, 'image Nature', { commandParams: ['Nature'] }))

    act(() => {
      result.current.insert(INSERT_TEST_COMMAND, { insertParams: { src: 'a.png' }, queryParams: ['tag'] })
    })

    expect(dispatchCommandSpy).toHaveBeenCalledWith(INSERT_TEST_COMMAND, { src: 'a.png', tag: 'Nature' })
  })

  it('passes an empty-string command param through instead of dropping it', async () => {
    const kit = await openMenuComposer()
    const dispatchCommandSpy = vi.spyOn(kit.editor, 'dispatchCommand')
    const { result } = kit.renderHook(() => useCardMenu(kit.editor, 'image', { commandParams: [''] }))

    act(() => {
      result.current.insert(INSERT_TEST_COMMAND, { queryParams: ['tag'] })
    })

    expect(dispatchCommandSpy).toHaveBeenCalledWith(INSERT_TEST_COMMAND, { tag: '' })
  })

  it('replaces the trigger paragraph before dispatching when replaceTriggerParagraph is set', async () => {
    const kit = await openMenuComposer()
    const dispatchCommandSpy = vi.spyOn(kit.editor, 'dispatchCommand')

    await updateEditor(kit.editor, () => {
      const paragraph = $createParagraphNode()
      paragraph.append($createTextNode('/html'))
      $getRoot().append(paragraph)
      paragraph.select()
    })

    const { result } = kit.renderHook(() => useCardMenu(kit.editor, 'html', { replaceTriggerParagraph: true }))

    await act(async () => {
      result.current.insert(INSERT_TEST_COMMAND, { insertParams: { html: '<p>x</p>' } })

      await tick()
    })
    expect(dispatchCommandSpy).toHaveBeenCalledWith(INSERT_TEST_COMMAND, { html: '<p>x</p>' })

    kit.editor.getEditorState().read(() => {
      const paragraph = $getRoot().getFirstChild()

      expect(paragraph?.getTextContent()).toBe('')
    })
  })
})
