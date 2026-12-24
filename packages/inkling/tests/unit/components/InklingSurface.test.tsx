import { ExtendedTextNode, extendedTextNodeReplacement } from '@kobato/document/nodes/base/nodes/ExtendedTextNode'
import { TKNode } from '@kobato/document/nodes/base/nodes/TKNode'
import InklingComposableEditor from '@kobato/inkling/components/InklingComposableEditor'
import InklingComposerBase from '@kobato/inkling/components/InklingComposerBase'
import InklingNestedComposer from '@kobato/inkling/components/InklingNestedComposer'
import InklingSurface from '@kobato/inkling/components/InklingSurface'
import {
  useSharedEditorStateContext,
  type SharedEditorStateContextValue,
} from '@kobato/inkling/context/SharedEditorStateContext'
import { CARDLESS_CORE_PLUGINS } from '@kobato/inkling/plugins/cardless-core-plugins'
import { TEST_COMPOSER_NODES } from '@kobato/inkling/tests/utils/composer-nodes'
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

function TopEditorProbe({
  onProbe,
}: {
  onProbe: (editor: LexicalEditor, shared: SharedEditorStateContextValue) => void
}) {
  const [editor] = useLexicalComposerContext()
  onProbe(editor, useSharedEditorStateContext())
  return null
}

function NestedSharedStateProbe({ onProbe }: { onProbe: (shared: SharedEditorStateContextValue) => void }) {
  onProbe(useSharedEditorStateContext())
  return null
}

function createNestedEditor() {
  return createEditor({ namespace: 'nested', nodes: NESTED_NODES, onError: () => undefined })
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
  const captureTop = (editor: LexicalEditor, shared: SharedEditorStateContextValue) => {
    topEditor = editor
    topSharedState = shared
  }
  const captureNested = (shared: SharedEditorStateContextValue) => {
    nestedSharedState = shared
  }
  return (
    <InklingComposerBase nodes={TEST_COMPOSER_NODES}>
      <InklingSurface corePlugins={CARDLESS_CORE_PLUGINS} onChange={onChange} placeholderText="top level">
        <TopEditorProbe onProbe={captureTop} />
        <InklingNestedComposer initialEditor={nestedEditor}>
          <InklingComposableEditor
            corePlugins={CARDLESS_CORE_PLUGINS}
            markdownTransformers={[]}
            placeholderText="nested"
          >
            <NestedSharedStateProbe onProbe={captureNested} />
          </InklingComposableEditor>
        </InklingNestedComposer>
      </InklingSurface>
    </InklingComposerBase>
  )
}

function BareHarness({ nestedEditor }: { nestedEditor: LexicalEditor }) {
  const captureTop = (editor: LexicalEditor, shared: SharedEditorStateContextValue) => {
    topEditor = editor
    topSharedState = shared
  }
  const captureNested = (shared: SharedEditorStateContextValue) => {
    nestedSharedState = shared
  }
  return (
    <InklingComposerBase nodes={TEST_COMPOSER_NODES}>
      <InklingComposableEditor corePlugins={CARDLESS_CORE_PLUGINS} placeholderText="top level">
        <TopEditorProbe onProbe={captureTop} />
        <InklingNestedComposer initialEditor={nestedEditor}>
          <InklingComposableEditor
            corePlugins={CARDLESS_CORE_PLUGINS}
            markdownTransformers={[]}
            placeholderText="nested"
          >
            <NestedSharedStateProbe onProbe={captureNested} />
          </InklingComposableEditor>
        </InklingNestedComposer>
      </InklingComposableEditor>
    </InklingComposerBase>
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

    render(<SurfaceHarness nestedEditor={nestedEditor} onChange={() => undefined} />)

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
