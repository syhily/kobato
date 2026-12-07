import { countWords } from '@kobato/document/utils/index'
import { WordCountPlugin } from '@kobato/inkling/plugins/WordCountPlugin'
import { renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import {
  cleanupSelectionEditors,
  createSelectionEditor,
  seedSelectionEditor,
  selectFirstText,
} from '@kobato/inkling/tests/utils/selection'
import { LexicalNestedComposer } from '@lexical/react/LexicalNestedComposer'
import { type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@kobato/document/utils/index', async (importActual) => {
  const actual = await importActual<typeof import('@kobato/document/utils/index')>()
  return { ...actual, countWords: vi.fn(actual.countWords) }
})

interface PluginProps {
  onChange?: (count: number) => void
  onSelectionChange?: (count: number | null) => void
  language?: string
}

interface PluginSlot {
  onChange?: (count: number) => void
  onSelectionChange?: (count: number | null) => void
}

const activeElementSpies: Array<{ mockRestore: () => void }> = []

function spyActiveElement(element: Element | null) {
  const spy = vi.spyOn(document, 'activeElement', 'get').mockReturnValue(element)
  activeElementSpies.push(spy)
  return spy
}

describe('WordCountPlugin', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    for (const spy of activeElementSpies.splice(0)) {
      spy.mockRestore()
    }
    cleanupSelectionEditors()
  })

  async function renderPlugin(
    props: PluginProps = {},
    composerLanguage?: string,
    existingKit?: ComposerKit,
  ): Promise<{
    kit: ComposerKit
    wordCountHandle: ComposerKit['wordCountHandle']
    rerender: (next: PluginProps) => void
    unmount: () => void
  }> {
    const kit =
      existingKit ??
      (await renderInComposer(
        composerLanguage === undefined ? {} : { composer: { wordCountLanguage: composerLanguage } },
      ))
    const propsRef = { current: props }
    const hook = kit.renderHook(() => WordCountPlugin({ ...propsRef.current }))
    return {
      kit,
      rerender: (next: PluginProps) => {
        propsRef.current = next
        hook.rerender()
      },
      unmount: hook.unmount,
      wordCountHandle: kit.wordCountHandle,
    }
  }

  async function renderPluginSlots(initialProps: { a: PluginSlot | null; b: PluginSlot | null }) {
    const kit = await renderInComposer()

    function slots(props: { a: PluginSlot | null; b: PluginSlot | null }): ReactNode {
      return (
        <>
          {props.a ? (
            <WordCountPlugin onChange={props.a.onChange} onSelectionChange={props.a.onSelectionChange} />
          ) : null}
          {props.b ? (
            <WordCountPlugin onChange={props.b.onChange} onSelectionChange={props.b.onSelectionChange} />
          ) : null}
        </>
      )
    }

    kit.render(slots(initialProps))
    return {
      kit,
      rerender: (props: { a: PluginSlot | null; b: PluginSlot | null }) => kit.render(slots(props)),
      wordCountHandle: kit.wordCountHandle,
    }
  }

  async function renderPluginInNestedEditor(props: PluginProps) {
    const kit = await renderInComposer()
    const nestedEditor = createSelectionEditor({ parentEditor: kit.editor })
    spyActiveElement(nestedEditor.getRootElement())
    kit.render(
      <LexicalNestedComposer initialEditor={nestedEditor}>
        <WordCountPlugin {...props} />
      </LexicalNestedComposer>,
    )
    return {
      kit,
      nestedEditor,
      unmount: () => kit.render(null),
      wordCountHandle: kit.wordCountHandle,
    }
  }

  async function seedNestedSelection() {
    const kit = await renderInComposer()
    const nestedEditor = createSelectionEditor({ parentEditor: kit.editor })
    await seedSelectionEditor(nestedEditor, ['Nested caption'])
    await selectFirstText(nestedEditor, 0, 6)
    spyActiveElement(nestedEditor.getRootElement())

    const onSelectionChange = vi.fn()
    kit.render(
      <LexicalNestedComposer initialEditor={nestedEditor}>
        <WordCountPlugin onSelectionChange={onSelectionChange} />
      </LexicalNestedComposer>,
    )

    return { kit, nestedEditor, onSelectionChange, wordCountHandle: kit.wordCountHandle }
  }

  it('counts words on mount with an empty editor', async () => {
    const onChange = vi.fn()
    await renderPlugin({ onChange })
    expect(onChange).toHaveBeenCalledWith(0)
  })

  it('publishes the shared callback on the word-count handle and clears it on unmount', async () => {
    const onChange = vi.fn()
    const { unmount, wordCountHandle } = await renderPlugin({ onChange })

    expect(wordCountHandle.getState().onChange).toBe(onChange)

    unmount()

    expect(wordCountHandle.getState().onChange).toBeNull()
  })

  it('does not publish the shared callback when mounted in a nested editor', async () => {
    const onChange = vi.fn()
    const { unmount, wordCountHandle } = await renderPluginInNestedEditor({ onChange })

    expect(wordCountHandle.getState().onChange).toBeNull()
    expect(onChange).toHaveBeenCalledWith(0)

    unmount()

    expect(wordCountHandle.getState().onChange).toBeNull()
  })

  it('publishes the language on the word-count handle and clears it on unmount (C7)', async () => {
    const onChange = vi.fn()
    const { unmount, wordCountHandle } = await renderPlugin({ onChange, language: 'zh' })

    expect(wordCountHandle.getState().language).toBe('zh')

    unmount()

    expect(wordCountHandle.getState().language).toBeNull()
  })
  it('keeps the language unset (regex fallback) when neither side names one', async () => {
    const onChange = vi.fn()
    const { wordCountHandle } = await renderPlugin({ onChange })

    expect(wordCountHandle.getState().language).toBeNull()
  })

  it('uses the composer wordCountLanguage when the plugin names none (host locale seam)', async () => {
    const onChange = vi.fn()
    const { unmount, wordCountHandle } = await renderPlugin({ onChange }, 'zh-CN')
    expect(wordCountHandle.getState().language).toBe('zh-CN')

    unmount()

    expect(wordCountHandle.getState().language).toBeNull()
  })

  it('lets an explicit plugin language win over the composer wordCountLanguage', async () => {
    const onChange = vi.fn()
    const { wordCountHandle } = await renderPlugin({ onChange, language: 'ja' }, 'zh-CN')

    expect(wordCountHandle.getState().language).toBe('ja')
  })

  it('does nothing when neither callback is supplied', async () => {
    const { wordCountHandle } = await renderPlugin()

    expect(wordCountHandle.getState()).toEqual({ onChange: null, onSelectionChange: null, language: null })
  })

  it('publishes the selection callback on the handle and emits an initial null', async () => {
    const onSelectionChange = vi.fn()
    const { unmount, wordCountHandle } = await renderPlugin({ onSelectionChange })

    expect(wordCountHandle.getState()).toEqual({
      onChange: null,
      onSelectionChange,
      language: null,
    })
    expect(onSelectionChange).toHaveBeenCalledTimes(1)
    expect(onSelectionChange).toHaveBeenLastCalledWith(null)

    unmount()

    expect(wordCountHandle.getState()).toEqual({ onChange: null, onSelectionChange: null, language: null })
  })

  it('publishes a selection-only plugin without an onChange channel', async () => {
    const onSelectionChange = vi.fn()
    const { wordCountHandle } = await renderPlugin({ onSelectionChange })

    expect(wordCountHandle.getState().onChange).toBeNull()
    expect(wordCountHandle.getState().onSelectionChange).toBe(onSelectionChange)
  })

  it('publishes the language for a selection-only plugin', async () => {
    const onSelectionChange = vi.fn()
    const { unmount, wordCountHandle } = await renderPlugin({ onSelectionChange }, 'zh-CN')

    expect(wordCountHandle.getState().language).toBe('zh-CN')

    unmount()

    expect(wordCountHandle.getState().language).toBeNull()
  })

  it('mounts and unmounts the document and selection counters independently', async () => {
    const kit = await renderInComposer()
    const editor = kit.editor
    await seedSelectionEditor(editor, ['Hello world'])
    spyActiveElement(editor.getRootElement())

    const onChange = vi.fn()
    const onSelectionChange = vi.fn()
    const { rerender, wordCountHandle } = await renderPlugin({ onSelectionChange }, undefined, kit)

    expect(wordCountHandle.getState().onChange).toBeNull()
    expect(wordCountHandle.getState().onSelectionChange).toBe(onSelectionChange)
    expect(vi.mocked(countWords)).not.toHaveBeenCalled()

    rerender({ onChange, onSelectionChange })
    expect(wordCountHandle.getState().onChange).toBe(onChange)
    expect(onChange).toHaveBeenCalledWith(2)

    onChange.mockClear()
    vi.mocked(countWords).mockClear()
    rerender({ onSelectionChange })
    expect(wordCountHandle.getState().onChange).toBeNull()
    await selectFirstText(editor, 0, 5)
    expect(onSelectionChange).toHaveBeenLastCalledWith(1)
    expect(onChange).not.toHaveBeenCalled()
    expect(vi.mocked(countWords)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(countWords).mock.calls[0]?.[0]).toBe('Hello')

    rerender({})
    expect(wordCountHandle.getState()).toEqual({ onChange: null, onSelectionChange: null, language: null })
  })

  it('counts a selection on the real editor and reports its words', async () => {
    const kit = await renderInComposer()
    const editor = kit.editor
    await seedSelectionEditor(editor, ['Hello world'])

    const onSelectionChange = vi.fn()
    await renderPlugin({ onSelectionChange }, undefined, kit)
    spyActiveElement(editor.getRootElement())

    await selectFirstText(editor, 0, 5)

    expect(onSelectionChange).toHaveBeenLastCalledWith(1)
  })

  it('does not publish selection state from a nested editor but still reports it', async () => {
    const { nestedEditor, onSelectionChange, wordCountHandle } = await seedNestedSelection()

    expect(wordCountHandle.getState()).toEqual({ onChange: null, onSelectionChange: null, language: null })

    expect(onSelectionChange).toHaveBeenLastCalledWith(1)
    expect(nestedEditor.getRootElement()).toBeTruthy()
  })

  it('counts pre-existing content on mount', async () => {
    const kit = await renderInComposer()
    const editor = kit.editor
    await seedSelectionEditor(editor, ['Hello world'])

    const onChange = vi.fn()
    await renderPlugin({ onChange }, undefined, kit)
    expect(onChange).toHaveBeenCalledWith(2)
  })

  it('does not count the full document for a selection-only plugin', async () => {
    const kit = await renderInComposer()
    const editor = kit.editor
    await seedSelectionEditor(
      editor,
      Array.from({ length: 40 }, (_, index) => `Paragraph ${index} with several words`),
    )
    spyActiveElement(editor.getRootElement())
    vi.mocked(countWords).mockClear()

    const onSelectionChange = vi.fn()
    await renderPlugin({ onSelectionChange }, undefined, kit)

    expect(vi.mocked(countWords)).not.toHaveBeenCalled()

    await selectFirstText(editor, 0, 9)
    expect(vi.mocked(countWords)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(countWords).mock.calls[0]?.[0]).toBe('Paragraph')
  })

  it('delivers the current value to a replacement callback', async () => {
    const kit = await renderInComposer()
    const editor = kit.editor
    await seedSelectionEditor(editor, ['Hello world'])
    spyActiveElement(editor.getRootElement())

    const first = vi.fn()
    const second = vi.fn()
    const { rerender } = await renderPlugin({ onSelectionChange: first }, undefined, kit)

    await selectFirstText(editor, 0, 5)
    expect(first).toHaveBeenLastCalledWith(1)

    rerender({ onSelectionChange: second })
    expect(second).toHaveBeenLastCalledWith(1)
  })

  it('reports new document and selection counts when setLanguage changes segmentation', async () => {
    const kit = await renderInComposer()
    const editor = kit.editor
    const cjk = '我今天在家吃了好多好多好吃的现在的我非常开心非常满足'
    await seedSelectionEditor(editor, [cjk])
    spyActiveElement(editor.getRootElement())
    const onChange = vi.fn()
    const onSelectionChange = vi.fn()
    const { rerender } = await renderPlugin({ onChange, onSelectionChange }, undefined, kit)

    await selectFirstText(editor, 0, cjk.length)

    expect(onChange).toHaveBeenLastCalledWith(cjk.length)
    expect(onSelectionChange).toHaveBeenLastCalledWith(cjk.length)

    rerender({ onChange, onSelectionChange, language: 'zh' })
    expect(onChange).toHaveBeenLastCalledWith(15)
    expect(onSelectionChange).toHaveBeenLastCalledWith(15)
  })
  it('does not recount the document when the selection callback changes', async () => {
    const kit = await renderInComposer()
    const editor = kit.editor
    await seedSelectionEditor(
      editor,
      Array.from({ length: 40 }, (_, index) => `Paragraph ${index} with several words`),
    )
    spyActiveElement(editor.getRootElement())

    const onChange = vi.fn()
    const first = vi.fn()
    const second = vi.fn()
    const { rerender } = await renderPlugin({ onChange, onSelectionChange: first }, undefined, kit)

    await selectFirstText(editor, 0, 9)
    expect(first).toHaveBeenLastCalledWith(1)
    expect(onChange).toHaveBeenCalledTimes(1)

    vi.mocked(countWords).mockClear()
    rerender({ onChange, onSelectionChange: second })

    expect(vi.mocked(countWords)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(countWords).mock.calls[0]?.[0]).toBe('Paragraph')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenLastCalledWith(1)
  })

  it('keeps onChange and onSelectionChange publishers independent on one editor', async () => {
    const onChange = vi.fn()
    const onSelectionChange = vi.fn()
    const { rerender, wordCountHandle } = await renderPluginSlots({
      a: { onChange },
      b: { onSelectionChange },
    })
    expect(wordCountHandle.getState().onChange).toBe(onChange)
    expect(wordCountHandle.getState().onSelectionChange).toBe(onSelectionChange)

    rerender({ a: { onChange }, b: null })
    expect(wordCountHandle.getState().onChange).toBe(onChange)
    expect(wordCountHandle.getState().onSelectionChange).toBeNull()

    rerender({ a: null, b: null })
    expect(wordCountHandle.getState().onChange).toBeNull()
  })

  it('does not resurrect A when A unmounts while B remains, then B unmounts', async () => {
    const first = vi.fn()
    const second = vi.fn()
    const { rerender, wordCountHandle } = await renderPluginSlots({
      a: { onChange: first },
      b: { onChange: second },
    })

    expect(wordCountHandle.getState().onChange).toBe(second)

    rerender({ a: null, b: { onChange: second } })
    expect(wordCountHandle.getState().onChange).toBe(second)

    rerender({ a: null, b: null })
    expect(wordCountHandle.getState().onChange).toBeNull()
  })

  it('restores a still-mounted predecessor: A→B→B cleanup→A cleanup', async () => {
    const first = vi.fn()
    const second = vi.fn()
    const { rerender, wordCountHandle } = await renderPluginSlots({
      a: { onChange: first },
      b: { onChange: second },
    })

    rerender({ a: { onChange: first }, b: null })
    expect(wordCountHandle.getState().onChange).toBe(first)

    rerender({ a: null, b: null })
    expect(wordCountHandle.getState().onChange).toBeNull()
  })
})
