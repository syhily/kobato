import InklingComposableEditor from '@kobato/inkling-internal/components/InklingComposableEditor'
import InklingComposer from '@kobato/inkling-internal/components/InklingComposer'
import InklingNestedComposer from '@kobato/inkling-internal/components/InklingNestedComposer'
import InklingSurface from '@kobato/inkling-internal/components/InklingSurface'
import {
  useSharedEditorStateContext,
  type SharedEditorStateContextValue,
} from '@kobato/inkling-internal/context/SharedEditorStateContext'
import { ExtendedTextNode, extendedTextNodeReplacement, TKNode } from '@kobato/inkling-internal/nodes/base'
import { CARDLESS_CORE_PLUGINS } from '@kobato/inkling-internal/plugins/cardless-core-plugins'
import { updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { LinkNode } from '@lexical/link'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { act, render, waitFor } from '@testing-library/react'
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  createEditor,
  HISTORY_PUSH_TAG,
  UNDO_COMMAND,
  type LexicalEditor,
  type SerializedEditorState,
} from 'lexical'
import React from 'react'
import { describe, expect, it, vi } from 'vitest'

const NESTED_NODES = [ExtendedTextNode, extendedTextNodeReplacement, TKNode, LinkNode]

let topEditor: LexicalEditor | undefined
let topSharedState: SharedEditorStateContextValue | undefined
let nestedSharedState: SharedEditorStateContextValue | undefined

function TopEditorProbe() {
  topEditor = useLexicalComposerContext()[0]
  topSharedState = useSharedEditorStateContext()
  return null
}

function NestedSharedStateProbe() {
  nestedSharedState = useSharedEditorStateContext()
  return null
}

function createNestedEditor() {
  return createEditor({ namespace: 'nested', nodes: NESTED_NODES, onError: () => {} })
}

async function setText(editor: LexicalEditor, text: string) {
  await updateEditor(
    editor,
    () => {
      const root = $getRoot()
      root.clear()
      root.append($createParagraphNode().append($createTextNode(text)))
    },
    { discrete: true, tag: HISTORY_PUSH_TAG },
  )
}

function getText(editor: LexicalEditor) {
  return editor.getEditorState().read(() => $getRoot().getTextContent())
}

function SurfaceHarness({
  nestedEditor,
  onChange,
}: {
  nestedEditor: LexicalEditor
  onChange: (editorState: SerializedEditorState) => void
}) {
  return (
    <InklingComposer>
      <InklingSurface corePlugins={CARDLESS_CORE_PLUGINS} onChange={onChange} placeholderText="top level">
        <TopEditorProbe />
        <InklingNestedComposer initialEditor={nestedEditor}>
          <InklingComposableEditor
            corePlugins={CARDLESS_CORE_PLUGINS}
            markdownTransformers={[]}
            placeholderText="nested"
          >
            <NestedSharedStateProbe />
          </InklingComposableEditor>
        </InklingNestedComposer>
      </InklingSurface>
    </InklingComposer>
  )
}

function BareHarness({ nestedEditor }: { nestedEditor: LexicalEditor }) {
  return (
    <InklingComposer>
      <InklingComposableEditor corePlugins={CARDLESS_CORE_PLUGINS} placeholderText="top level">
        <TopEditorProbe />
        <InklingNestedComposer initialEditor={nestedEditor}>
          <InklingComposableEditor
            corePlugins={CARDLESS_CORE_PLUGINS}
            markdownTransformers={[]}
            placeholderText="nested"
          >
            <NestedSharedStateProbe />
          </InklingComposableEditor>
        </InklingNestedComposer>
      </InklingComposableEditor>
    </InklingComposer>
  )
}

describe('InklingSurface', () => {
  it('routes nested-editor changes to the shared onChange as the top-level document', async () => {
    const nestedEditor = createNestedEditor()
    await setText(nestedEditor, 'nested content')
    const onChange = vi.fn<(editorState: SerializedEditorState) => void>()

    render(<SurfaceHarness nestedEditor={nestedEditor} onChange={onChange} />)

    await setText(nestedEditor, 'nested content edited')

    await waitFor(() => {
      expect(onChange).toHaveBeenCalled()
    })

    const payload = onChange.mock.calls.at(-1)![0]
    expect(payload).toEqual(topEditor!.getEditorState().toJSON())
    expect(JSON.stringify(payload)).not.toContain('nested content edited')
    expect(getText(nestedEditor)).toBe('nested content edited')
  })

  it('shares one history state across top-level and nested editors, so nested edits join the top-level undo stack', async () => {
    const nestedEditor = createNestedEditor()
    await setText(nestedEditor, 'nested content')

    render(<SurfaceHarness nestedEditor={nestedEditor} onChange={() => {}} />)

    expect(topSharedState).toBeDefined()
    expect(nestedSharedState).toBeDefined()
    expect(nestedSharedState!.historyState).toBe(topSharedState!.historyState)

    await setText(nestedEditor, 'first edit')
    await setText(nestedEditor, 'second edit')

    const undoStack = topSharedState!.historyState.undoStack as { editor: LexicalEditor }[]
    expect(undoStack.some((entry) => entry.editor === nestedEditor)).toBe(true)

    act(() => {
      topEditor!.dispatchCommand(UNDO_COMMAND, undefined)
    })
    await waitFor(() => {
      expect(getText(nestedEditor)).toBe('first edit')
    })
  })

  it('falls back to per-instance history states when composed without a surface', async () => {
    const nestedEditor = createNestedEditor()
    await setText(nestedEditor, 'nested content')

    render(<BareHarness nestedEditor={nestedEditor} />)

    expect(nestedSharedState!.historyState).not.toBe(topSharedState!.historyState)

    await setText(nestedEditor, 'first edit')
    await setText(nestedEditor, 'second edit')
    act(() => {
      topEditor!.dispatchCommand(UNDO_COMMAND, undefined)
    })
    expect(getText(nestedEditor)).toBe('second edit')

    act(() => {
      nestedEditor.dispatchCommand(UNDO_COMMAND, undefined)
    })
    await waitFor(() => {
      expect(getText(nestedEditor)).toBe('first edit')
    })
  })
})
