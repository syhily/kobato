import type { CardPickerStore } from '@kobato/inkling/plugins/behaviour/card-picker-store'
import type { CardSelectionStore } from '@kobato/inkling/plugins/behaviour/card-selection-store'
import type { HostIntegrationValueOptions } from '@kobato/inkling/tests/utils/host-integration-context'

import InklingComposerBase from '@kobato/inkling/components/InklingComposerBase'
import InklingEditor from '@kobato/inkling/components/InklingEditor'
import { useCardPickerStore } from '@kobato/inkling/context/CardPickerStoreContext'
import { useCardSelectionStore } from '@kobato/inkling/context/CardSelectionStoreContext'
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
}

export interface ComposerKit {
  editor: LexicalEditor
  cardSelectionStore: CardSelectionStore
  cardPickerStore: CardPickerStore
  addCard: (createNode: () => LexicalNode) => Promise<NodeKey>
  selectCard: (nodeKey: NodeKey, state?: { selected?: boolean; editing?: boolean }) => Promise<void>
  unmount: () => void
}

const composerErrors: Error[] = []

const EMPTY_ERROR_INFO: ErrorInfo = {}

interface CapturedKit {
  editor: LexicalEditor | undefined
  cardSelectionStore: CardSelectionStore | undefined
  cardPickerStore: CardPickerStore | undefined
}

function EditorProbe({ onCapture }: { onCapture: (captured: CapturedKit) => void }) {
  const [editor] = useLexicalComposerContext()
  const cardSelectionStore = useCardSelectionStore()
  const cardPickerStore = useCardPickerStore()
  onCapture({ cardPickerStore, cardSelectionStore, editor })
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
}: ComposerKitOptions = {}): Promise<ComposerKit> {
  const hostIntegrationValue = createHostIntegrationValue(hostIntegration)
  const composerOnError = (error: unknown, info?: ErrorInfo) => {
    composerErrors.push(
      error instanceof Error ? error : new Error(`the composer reported a non-Error value: ${String(error)}`),
    )
    hostIntegrationValue.onError(error, info ?? EMPTY_ERROR_INFO)
  }

  let captured: CapturedKit = { cardPickerStore: undefined, cardSelectionStore: undefined, editor: undefined }

  const view = render(
    <InklingComposerBase
      cardConfig={hostIntegrationValue.cardConfig}
      darkMode={darkMode}
      dragScrollContainerSelector={hostIntegrationValue.dragScrollContainerSelector}
      fileUploader={hostIntegrationValue.fileUploader}
      initialEditorState={initialEditorState}
      nodes={nodes}
      onError={composerOnError}
    >
      <EditorProbe
        onCapture={(probeCaptured) => {
          captured = probeCaptured
        }}
      />
      <InklingEditor />
      {children}
    </InklingComposerBase>,
  )

  const { cardPickerStore, cardSelectionStore, editor } = captured
  if (!editor || !cardSelectionStore || !cardPickerStore) {
    throw new Error('the kit editor probe did not capture the composer editor and stores')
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

  return {
    addCard,
    cardPickerStore,
    cardSelectionStore,
    editor,
    selectCard,
    unmount: () => {
      view.unmount()
    },
  }
}
