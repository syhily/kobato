import type { CardPickerRenderProps } from '@kobato/document/nodes/cards/host-card-registry'
import type { CorePluginScope } from '@kobato/inkling/plugins/core-plugin-list'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { AudioNode } from '@kobato/document/nodes/AudioNode'
import { generateDecoratorNode } from '@kobato/document/nodes/base/generate-decorator-node'
import { resolveCardInsertCommand } from '@kobato/document/nodes/cards/card-commands'
import { getHostCard, registerCardPicker, resolveCardPicker } from '@kobato/document/nodes/cards/host-card-registry'
import { defineCard } from '@kobato/document/nodes/cards/host-cards'
import { useCardPicker } from '@kobato/inkling/hooks/useCardPicker'
import { useCardWriter } from '@kobato/inkling/hooks/useCardWriter'
import { getCardInsertRegistrations } from '@kobato/inkling/nodes/cards/card-insert-commands'
import { INSERT_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { CORE_PLUGINS } from '@kobato/inkling/plugins/CorePlugins'
import { renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { TEST_COMPOSER_NODES } from '@kobato/inkling/tests/utils/composer-nodes'
import { createTestEditor, tick, updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { act, screen } from '@testing-library/react'
import {
  $createParagraphNode,
  $getNodeByKey,
  $getRoot,
  HISTORY_MERGE_TAG,
  UNDO_COMMAND,
  type LexicalNode,
  type NodeKey,
} from 'lexical'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

const pickerRender = vi.fn((_props: CardPickerRenderProps) => <div data-testid="picker-dialog" />)

const pickerWidget = defineCard({
  nodeType: 'pickerWidget',
  baseNode: generateDecoratorNode({
    nodeType: 'pickerWidget',
    properties: [{ name: 'src', default: '' }] as const,
  }),
  insert: {},
  toolbarLabel: 'picker-widget',
  picker: { render: pickerRender, autoOpenOnInsert: true },
  render: () => null,
})

const manualPickerWidget = defineCard({
  nodeType: 'manualPickerWidget',
  baseNode: generateDecoratorNode({ nodeType: 'manualPickerWidget' }),
  insert: {},
  toolbarLabel: 'manual-picker-widget',
  picker: { render: () => null },
  render: () => null,
})

const pickerlessWidget = defineCard({
  nodeType: 'pickerlessWidget',
  baseNode: generateDecoratorNode({ nodeType: 'pickerlessWidget' }),
  insert: {},
  toolbarLabel: 'pickerless-widget',
  render: () => null,
})

const FIXTURE_NODES = [pickerWidget.node, manualPickerWidget.node, pickerlessWidget.node]

const COMPOSER_NODES = [...TEST_COMPOSER_NODES, ...FIXTURE_NODES]

type FixtureCard = typeof pickerWidget | typeof manualPickerWidget | typeof pickerlessWidget

async function appendFixtureCard(
  kit: ComposerKit,
  card: FixtureCard,
  dataset: Record<string, string> = {},
): Promise<NodeKey> {
  return kit.addCard(() => new card.node(dataset))
}

describe('the pick seam registration', () => {
  it('stores the picker spec verbatim on the host registry record', () => {
    expect(getHostCard('pickerWidget')?.spec.picker).toEqual({
      render: pickerRender,
      autoOpenOnInsert: true,
    })
    expect(getHostCard('manualPickerWidget')?.spec.picker?.autoOpenOnInsert).toBeUndefined()
    expect(getHostCard('pickerlessWidget')?.spec.picker).toBeUndefined()
  })

  it('projects pickerAutoOpen onto the host card insert registrations only', () => {
    const registrations = getCardInsertRegistrations()
    expect(registrations.find((registration) => registration.nodeType === 'pickerWidget')?.pickerAutoOpen).toBe(true)
    expect(registrations.find((registration) => registration.nodeType === 'manualPickerWidget')?.pickerAutoOpen).toBe(
      false,
    )

    expect(registrations.filter((registration) => registration.pickerAutoOpen).map((r) => r.nodeType)).toEqual([
      'pickerWidget',
    ])
  })
})

describe('useCardPicker', () => {
  async function mountPickerHarness() {
    const kit = await renderInComposer({ nodes: COMPOSER_NODES })
    const hook = kit.renderHook(() => useCardPicker())
    return { kit, result: hook.result, store: kit.cardPickerStore }
  }

  it('opens the picker for a card that declares one and closes it again', async () => {
    const { kit, result, store } = await mountPickerHarness()
    const nodeKey = await appendFixtureCard(kit, pickerWidget, { src: 'x' })

    act(() => result.current.open(nodeKey))
    expect(store.getState().request).toEqual({ nodeKey, nodeType: 'pickerWidget' })

    act(() => result.current.close())
    expect(store.getState().request).toBeNull()
  })

  it('no-ops for a pickerless card and for a missing node', async () => {
    const { kit, result, store } = await mountPickerHarness()
    const pickerlessKey = await appendFixtureCard(kit, pickerlessWidget)

    act(() => result.current.open(pickerlessKey))
    act(() => result.current.open('missing-key'))
    expect(store.getState().request).toBeNull()
  })

  it('no-ops on a read-only editor — a read-only surface never originates pick requests', async () => {
    const { kit, result, store } = await mountPickerHarness()
    const nodeKey = await appendFixtureCard(kit, pickerWidget, { src: 'x' })

    kit.editor.setEditable(false)
    act(() => result.current.open(nodeKey))
    expect(store.getState().request).toBeNull()

    kit.editor.setEditable(true)
    act(() => result.current.open(nodeKey))
    expect(store.getState().request).toEqual({ nodeKey, nodeType: 'pickerWidget' })
  })
})

describe('CardPickerHostPlugin', () => {
  async function mountHostPlugin() {
    return renderInComposer({ nodes: COMPOSER_NODES })
  }

  it('renders the picker spec exactly once for the active request, with editor/nodeKey/close', async () => {
    const kit = await mountHostPlugin()
    const nodeKey = await appendFixtureCard(kit, pickerWidget, { src: 'x' })

    expect(screen.queryByTestId('picker-dialog')).toBeNull()
    expect(pickerRender).not.toHaveBeenCalled()

    act(() => {
      kit.cardPickerStore.setState({ request: { nodeKey, nodeType: 'pickerWidget' } })
    })
    expect(screen.getAllByTestId('picker-dialog')).toHaveLength(1)
    expect(pickerRender).toHaveBeenCalledTimes(1)
    const renderProps = pickerRender.mock.calls[0]?.[0]
    expect(renderProps?.editor).toBe(kit.editor)
    expect(renderProps).toMatchObject({ nodeKey, fromInsert: false })
    expect(typeof renderProps?.close).toBe('function')

    const close = unsafeCast<() => void>(pickerRender.mock.calls[0]?.[0].close)
    act(() => close())
    expect(kit.cardPickerStore.getState().request).toBeNull()
    expect(screen.queryByTestId('picker-dialog')).toBeNull()
  })

  it('drops the request when the card is deleted while the picker is open', async () => {
    const kit = await mountHostPlugin()
    const nodeKey = await appendFixtureCard(kit, pickerWidget, { src: 'x' })

    act(() => {
      kit.cardPickerStore.setState({ request: { nodeKey, nodeType: 'pickerWidget' } })
    })
    expect(kit.cardPickerStore.getState().request).not.toBeNull()

    await act(async () => {
      await updateEditor(kit.editor, () => {
        $getNodeByKey(nodeKey)?.remove()
      })
      await tick()
    })
    expect(kit.cardPickerStore.getState().request).toBeNull()
  })

  it('drops the request immediately when the node is already gone at registration', async () => {
    const kit = await mountHostPlugin()
    const nodeKey = await appendFixtureCard(kit, pickerWidget, { src: 'x' })
    await updateEditor(kit.editor, () => {
      $getNodeByKey(nodeKey)?.remove()
    })

    act(() => {
      kit.cardPickerStore.setState({ request: { nodeKey, nodeType: 'pickerWidget' } })
    })
    expect(kit.cardPickerStore.getState().request).toBeNull()
  })

  it('drops the active request on unmount — the readOnly toggle must not strand it', async () => {
    const kit = await mountHostPlugin()
    const nodeKey = await appendFixtureCard(kit, pickerWidget, { src: 'x' })

    act(() => {
      kit.cardPickerStore.setState({ request: { nodeKey, nodeType: 'pickerWidget' } })
    })
    expect(screen.queryByTestId('picker-dialog')).not.toBeNull()

    kit.unmount()
    expect(kit.cardPickerStore.getState().request).toBeNull()
  })
})

describe('autoOpenOnInsert', () => {
  async function mountRegistrar() {
    const kit = await renderInComposer({ nodes: COMPOSER_NODES })
    await tick()
    return kit
  }

  async function seedSelection(kit: ComposerKit) {
    await updateEditor(kit.editor, () => {
      const paragraph = $createParagraphNode()
      $getRoot().append(paragraph)
      paragraph.select()
    })
  }

  it('opens the picker on the freshly inserted node', async () => {
    const kit = await mountRegistrar()
    await seedSelection(kit)

    act(() => {
      kit.editor.dispatchCommand(resolveCardInsertCommand('pickerWidget'), {})
    })

    const request = kit.cardPickerStore.getState().request
    expect(request?.nodeType).toBe('pickerWidget')

    await tick()

    kit.editor.getEditorState().read(() => {
      expect($getNodeByKey(request?.nodeKey ?? '')?.getType()).toBe('pickerWidget')
    })
  })

  it('keeps the same-tick insert request alive — the picker dialog stays in the document', async () => {
    const kit = await mountRegistrar()
    await seedSelection(kit)

    await act(async () => {
      await updateEditor(kit.editor, () => {
        kit.editor.dispatchCommand(INSERT_CARD_COMMAND, {
          cardNode: new pickerWidget.node({}),
          openPicker: true,
        })
      })
      await tick()
    })

    expect(kit.cardPickerStore.getState().request).toMatchObject({ nodeType: 'pickerWidget', fromInsert: true })
    expect(screen.queryByTestId('picker-dialog')).not.toBeNull()
  })

  it('does not open the picker for an insert without the flag', async () => {
    const kit = await mountRegistrar()
    await seedSelection(kit)

    act(() => {
      kit.editor.dispatchCommand(resolveCardInsertCommand('manualPickerWidget'), {})
    })

    expect(kit.cardPickerStore.getState().request).toBeNull()
  })

  it('never opens the picker on an editor-state load — only the insert command triggers it', async () => {
    const source = createTestEditor({ nodes: FIXTURE_NODES })
    await updateEditor(source, () => {
      $getRoot().append(new pickerWidget.node({ src: 'x' }))
    })
    const serialized = JSON.stringify(source.getEditorState().toJSON())

    const kit = await mountRegistrar()
    kit.editor.setEditorState(kit.editor.parseEditorState(serialized))
    await tick()

    expect(kit.cardPickerStore.getState().request).toBeNull()

    kit.editor.getEditorState().read(() => {
      expect($getRoot().getFirstChild()?.getType()).toBe('pickerWidget')
    })
  })
})

describe('the variant picker channel (registerCardPicker)', () => {
  const audioPickerRender = vi.fn((_props: CardPickerRenderProps) => <div data-testid="audio-picker" />)
  registerCardPicker('audio', { render: audioPickerRender })
  it('resolves the override for a picker-less built-in type, host spec first', () => {
    expect(resolveCardPicker('audio')?.render).toBe(audioPickerRender)

    expect(resolveCardPicker('pickerWidget')?.render).toBe(pickerRender)
    expect(resolveCardPicker('pickerlessWidget')).toBeUndefined()
  })

  it('enforces one picker per node type across both channels', () => {
    expect(() => registerCardPicker('audio', { render: () => null })).toThrow(/already registered/)
    expect(() => registerCardPicker('pickerWidget', { render: () => null })).toThrow(/already registered/)
    expect(() =>
      defineCard({
        nodeType: 'audio',
        baseNode: generateDecoratorNode({ nodeType: 'audioClone' }),
        toolbarLabel: 'audio-clone',
        picker: { render: () => null },
        render: () => null,
      }),
    ).toThrow(/already declared/)
    expect(() =>
      defineCard({
        nodeType: 'audioVariantWithPicker',
        baseNode: generateDecoratorNode({ nodeType: 'audioVariantWithPicker' }),
        toolbarLabel: 'audio-variant',
        picker: { render: () => null },
        render: () => null,
      }),
    ).not.toThrow()

    expect(() => registerCardPicker('audioVariantWithPicker', { render: () => null })).toThrow(/already registered/)
  })

  it('opens the override picker from useCardPicker for a built-in card node', async () => {
    const kit = await renderInComposer({ nodes: COMPOSER_NODES })
    const nodeKey = await kit.addCard(() => new AudioNode({ src: 'https://example.com/song.mp3' }))

    const hook = kit.renderHook(() => useCardPicker())
    act(() => hook.result.current.open(nodeKey))
    expect(kit.cardPickerStore.getState().request).toEqual({ nodeKey, nodeType: 'audio' })
  })

  it('renders the override picker in the host plugin', async () => {
    const kit = await renderInComposer({ nodes: COMPOSER_NODES })
    const nodeKey = await kit.addCard(() => new AudioNode({ src: 'https://example.com/song.mp3' }))

    act(() => {
      kit.cardPickerStore.setState({ request: { nodeKey, nodeType: 'audio' } })
    })
    expect(screen.getAllByTestId('audio-picker')).toHaveLength(1)
    expect(audioPickerRender).toHaveBeenCalledTimes(1)
    const audioRenderProps = audioPickerRender.mock.calls[0]?.[0]
    expect(audioRenderProps?.editor).toBe(kit.editor)
    expect(audioRenderProps).toMatchObject({ nodeKey, fromInsert: false })
    expect(typeof audioRenderProps?.close).toBe('function')
  })

  it('accepts autoOpenOnInsert on the variant channel — the flag rides the insert registration', () => {
    registerCardPicker('audioAutoOpenVariant', { render: () => null, autoOpenOnInsert: true })

    expect(resolveCardPicker('audioAutoOpenVariant')?.autoOpenOnInsert).toBe(true)
  })

  it('writes the pick request when INSERT_CARD_COMMAND carries openPicker: true', async () => {
    const kit = await renderInComposer({ nodes: COMPOSER_NODES })
    await updateEditor(kit.editor, () => {
      const paragraph = $createParagraphNode()
      $getRoot().append(paragraph)
      paragraph.select()
    })

    await updateEditor(kit.editor, () => {
      kit.editor.dispatchCommand(INSERT_CARD_COMMAND, {
        cardNode: new pickerWidget.node({}),
        openPicker: true,
      })
    })

    expect(kit.cardPickerStore.getState().request).toMatchObject({ nodeType: 'pickerWidget', fromInsert: true })

    kit.cardPickerStore.setState({ request: null })
    await updateEditor(kit.editor, () => {
      kit.editor.dispatchCommand(INSERT_CARD_COMMAND, { cardNode: new pickerWidget.node({}) })
    })
    expect(kit.cardPickerStore.getState().request).toBeNull()
  })
})

describe('the picker host mount gate', () => {
  it('mounts only on non-nested, editable surfaces', () => {
    const entry = CORE_PLUGINS.find((plugin) => plugin.key === 'card-picker-host')
    expect(entry?.when).toBeDefined()
    const scope = unsafeCast<CorePluginScope>({ isNested: false, readOnly: false })
    expect(entry?.when?.(scope)).toBe(true)
    expect(entry?.when?.({ ...scope, readOnly: true })).toBe(false)
    expect(entry?.when?.({ ...scope, isNested: true })).toBe(false)
  })
})

describe('the insert-then-pick undo entry (fromInsert)', () => {
  type PickerWidgetNode = LexicalNode & { src: string }
  const isPickerWidgetNode = (node: unknown): node is PickerWidgetNode => node instanceof pickerWidget.node

  async function mountRegistrar() {
    const kit = await renderInComposer({ nodes: COMPOSER_NODES })
    await tick()
    return kit
  }

  async function insertWithAutoOpen(kit: ComposerKit): Promise<NodeKey> {
    await updateEditor(kit.editor, () => {
      const paragraph = $createParagraphNode()
      $getRoot().append(paragraph)
      paragraph.select()
    })
    await act(async () => {
      kit.editor.dispatchCommand(resolveCardInsertCommand('pickerWidget'), {})

      await tick()
    })
    const request = kit.cardPickerStore.getState().request
    expect(request?.nodeType).toBe('pickerWidget')
    expect(request?.fromInsert).toBe(true)
    return request?.nodeKey ?? ''
  }

  function readCardSrc(kit: ComposerKit, nodeKey: NodeKey): string | null {
    return kit.editor.getEditorState().read(() => {
      const node = $getNodeByKey(nodeKey)
      return isPickerWidgetNode(node) ? node.src : null
    })
  }

  function cardExists(kit: ComposerKit, nodeKey: NodeKey): boolean {
    return kit.editor.getEditorState().read(() => $getNodeByKey(nodeKey) !== null)
  }

  async function undo(kit: ComposerKit) {
    await act(async () => {
      kit.editor.dispatchCommand(UNDO_COMMAND, undefined)
      await tick()
    })
  }

  it('merges a from-insert pick write into the insert entry — one undo retracts both', async () => {
    const kit = await mountRegistrar()
    const nodeKey = await insertWithAutoOpen(kit)

    const seenTags: string[][] = []
    kit.editor.registerUpdateListener(({ tags }) => {
      seenTags.push([...tags])
    })
    const { result } = kit.renderHook(() => useCardWriter(nodeKey, isPickerWidgetNode))
    await act(async () => {
      result.current(
        (node) => {
          node.src = 'picked'
        },
        { mergeHistory: true },
      )
      await tick()
    })
    expect(readCardSrc(kit, nodeKey)).toBe('picked')
    expect(seenTags.some((tags) => tags.includes(HISTORY_MERGE_TAG))).toBe(true)

    await undo(kit)
    expect(cardExists(kit, nodeKey)).toBe(false)
  })

  it('keeps an unflagged pick write a discrete undo entry (the replace path)', async () => {
    const kit = await mountRegistrar()
    const nodeKey = await insertWithAutoOpen(kit)

    const { result } = kit.renderHook(() => useCardWriter(nodeKey, isPickerWidgetNode))
    await act(async () => {
      result.current((node) => {
        node.src = 'picked'
      })
      await tick()
    })
    expect(readCardSrc(kit, nodeKey)).toBe('picked')

    await undo(kit)
    expect(cardExists(kit, nodeKey)).toBe(true)
    expect(readCardSrc(kit, nodeKey)).toBe('')

    await undo(kit)
    expect(cardExists(kit, nodeKey)).toBe(false)
  })
})

describe('headless purity', () => {
  it('the headless surface never references the pick seam', () => {
    const headlessFiles = readdirSync('packages/document/src/headless', { recursive: true })
      .filter((entry): entry is string => typeof entry === 'string' && entry.endsWith('.ts'))
      .map((entry) => `packages/document/src/headless/${entry}`)
    expect(headlessFiles.length).toBeGreaterThan(0)
    for (const file of headlessFiles) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(
        /useCardPicker|CardPickerHostPlugin|cardPickerStore|CardPickerStoreContext/,
      )
    }
  })
})
