import type { InklingComposerProps } from '@kobato/inkling/components/InklingComposerBase'
import type { InklingEditorProps } from '@kobato/inkling/components/InklingEditor'
import type { CardPickerStore } from '@kobato/inkling/plugins/behaviour/card-picker-store'
import type { CardSelectionStore } from '@kobato/inkling/plugins/behaviour/card-selection-store'
import type { DragDropHandle } from '@kobato/inkling/plugins/behaviour/drag-drop-handle'
import type { FootnoteHandle } from '@kobato/inkling/plugins/behaviour/footnote-handle'
import type { TKHandle } from '@kobato/inkling/plugins/behaviour/tk-handle'
import type { WordCountHandle } from '@kobato/inkling/plugins/behaviour/word-count-handle'
import type { HostIntegrationValueOptions } from '@kobato/inkling/tests/utils/host-integration-context'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import InklingComposerBase from '@kobato/inkling/components/InklingComposerBase'
import InklingEditor from '@kobato/inkling/components/InklingEditor'
import { useCardPickerStore } from '@kobato/inkling/context/CardPickerStoreContext'
import { useCardSelectionStore } from '@kobato/inkling/context/CardSelectionStoreContext'
import { useDragDropHandle } from '@kobato/inkling/context/DragDropHandleContext'
import { useFootnoteHandle } from '@kobato/inkling/context/FootnoteHandleContext'
import { useTKHandle } from '@kobato/inkling/context/TKHandleContext'
import { useWordCountHandle } from '@kobato/inkling/context/WordCountHandleContext'
import { TEST_COMPOSER_NODES } from '@kobato/inkling/tests/utils/composer-nodes'
import { createHostIntegrationValue } from '@kobato/inkling/tests/utils/host-integration-context'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { act, cleanup, render } from '@testing-library/react'
import { $getRoot, type CreateEditorArgs, type LexicalEditor, type LexicalNode, type NodeKey } from 'lexical'
import { type ErrorInfo, type ReactNode } from 'react'
import { afterEach, expect } from 'vitest'

export interface ComposerKitOptions {
  nodes?: CreateEditorArgs['nodes']
  initialEditorState?: string | null
  darkMode?: boolean
  hostIntegration?: HostIntegrationValueOptions
  children?: ReactNode
  wrapper?: (tree: ReactNode) => ReactNode
  composer?: Partial<
    Omit<
      InklingComposerProps,
      | 'children'
      | 'nodes'
      | 'onError'
      | 'initialEditorState'
      | 'darkMode'
      | 'cardConfig'
      | 'fileUploader'
      | 'dragScrollContainerSelector'
    >
  >
  editor?: Omit<InklingEditorProps, 'children'>
}

export interface ComposerRenderedHook<T> {
  result: { current: T }
  rerender: () => void
  unmount: () => void
}

export interface ComposerKit {
  editor: LexicalEditor
  cardSelectionStore: CardSelectionStore
  cardPickerStore: CardPickerStore
  wordCountHandle: WordCountHandle
  tkHandle: TKHandle
  footnoteHandle: FootnoteHandle
  dragDropHandle: DragDropHandle
  addCard: (createNode: () => LexicalNode) => Promise<NodeKey>
  selectCard: (nodeKey: NodeKey, state?: { selected?: boolean; editing?: boolean }) => Promise<void>
  render: (children: ReactNode) => HTMLElement
  renderHook: <T>(callback: () => T) => ComposerRenderedHook<T>
  unmount: () => void
}

const composerErrors: Error[] = []

const EMPTY_ERROR_INFO: ErrorInfo = {}

interface CapturedKit {
  editor: LexicalEditor | undefined
  cardSelectionStore: CardSelectionStore | undefined
  cardPickerStore: CardPickerStore | undefined
  wordCountHandle: WordCountHandle | undefined
  tkHandle: TKHandle | undefined
  footnoteHandle: FootnoteHandle | undefined
  dragDropHandle: DragDropHandle | undefined
}

function EditorProbe({ onCapture }: { onCapture: (captured: CapturedKit) => void }) {
  const [editor] = useLexicalComposerContext()
  const cardSelectionStore = useCardSelectionStore()
  const cardPickerStore = useCardPickerStore()
  const wordCountHandle = useWordCountHandle()
  const tkHandle = useTKHandle()
  const footnoteHandle = useFootnoteHandle()
  const dragDropHandle = useDragDropHandle()
  onCapture({ cardPickerStore, cardSelectionStore, dragDropHandle, editor, footnoteHandle, tkHandle, wordCountHandle })
  return null
}

afterEach(() => {
  cleanup()
  const recorded = [...composerErrors]
  composerErrors.length = 0
  expect(recorded).toEqual([])
})

export async function renderInComposer({
  nodes = TEST_COMPOSER_NODES,
  initialEditorState = null,
  darkMode = false,
  hostIntegration = {},
  children = null,
  wrapper,
  composer = {},
  editor: editorOptions = {},
}: ComposerKitOptions = {}): Promise<ComposerKit> {
  const hostIntegrationValue = createHostIntegrationValue(hostIntegration)
  const composerOnError = (error: unknown, info?: ErrorInfo) => {
    composerErrors.push(
      error instanceof Error ? error : new Error(`the composer reported a non-Error value: ${String(error)}`),
    )
    hostIntegrationValue.onError(error, info ?? EMPTY_ERROR_INFO)
  }

  let captured: CapturedKit = {
    cardPickerStore: undefined,
    cardSelectionStore: undefined,
    dragDropHandle: undefined,
    editor: undefined,
    footnoteHandle: undefined,
    tkHandle: undefined,
    wordCountHandle: undefined,
  }

  let mountedChildren: ReactNode = children

  const buildTree = () => {
    const tree = (
      <InklingComposerBase
        cardConfig={hostIntegrationValue.cardConfig}
        darkMode={darkMode}
        dragScrollContainerSelector={hostIntegrationValue.dragScrollContainerSelector}
        fileUploader={hostIntegrationValue.fileUploader}
        initialEditorState={initialEditorState}
        nodes={nodes}
        onError={composerOnError}
        {...composer}
      >
        <EditorProbe
          onCapture={(probeCaptured) => {
            captured = probeCaptured
          }}
        />
        <InklingEditor {...editorOptions} />
        <ComposerHost>{mountedChildren}</ComposerHost>
      </InklingComposerBase>
    )
    return wrapper ? wrapper(tree) : tree
  }

  const view = render(buildTree())

  const { cardPickerStore, cardSelectionStore, dragDropHandle, editor, footnoteHandle, tkHandle, wordCountHandle } =
    captured
  if (
    !editor ||
    !cardSelectionStore ||
    !cardPickerStore ||
    !wordCountHandle ||
    !tkHandle ||
    !footnoteHandle ||
    !dragDropHandle
  ) {
    throw new Error('the kit editor probe did not capture the composer editor and stores')
  }

  const setContent = (nextChildren: ReactNode): HTMLElement => {
    act(() => {
      mountedChildren = nextChildren
      view.rerender(buildTree())
    })
    const host = view.container.querySelector<HTMLElement>('[data-composer-kit-host]')
    if (!host) {
      throw new Error('the kit render host did not mount')
    }
    return host
  }

  const addCard = (createNode: () => LexicalNode): Promise<NodeKey> =>
    act(async () => {
      let nodeKey: NodeKey | undefined
      await new Promise<void>((resolve) => {
        editor.update(
          () => {
            const node = createNode()
            $getRoot().append(node)
            nodeKey = node.getKey()
          },
          { onUpdate: () => resolve() },
        )
      })
      if (!nodeKey) {
        throw new Error('the appended card did not receive a node key')
      }
      return nodeKey
    })

  const selectCard = (nodeKey: NodeKey, state: { selected?: boolean; editing?: boolean } = {}): Promise<void> =>
    act(async () => {
      cardSelectionStore.setState({
        isEditingCard: state.editing ?? false,
        selectedCardKey: state.selected === false ? null : nodeKey,
      })
    })

  const renderHook = <T,>(callback: () => T): ComposerRenderedHook<T> => {
    const result: { current: T } = { current: unsafeCast<T>(undefined) }
    const probe = () => (
      <HookProbe
        callback={callback}
        onResult={(value) => {
          result.current = value
        }}
      />
    )
    setContent(probe())
    return {
      rerender: () => setContent(probe()),
      result,
      unmount: () => setContent(null),
    }
  }

  return {
    addCard,
    cardPickerStore,
    cardSelectionStore,
    dragDropHandle,
    editor,
    footnoteHandle,
    render: setContent,
    renderHook,
    selectCard,
    tkHandle,
    unmount: () => {
      view.unmount()
    },
    wordCountHandle,
  }
}

function ComposerHost({ children }: { children: ReactNode }) {
  return <div data-composer-kit-host="">{children}</div>
}

function HookProbe<T>({ callback, onResult }: { callback: () => T; onResult: (value: T) => void }) {
  onResult(callback())
  return null
}
