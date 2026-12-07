import type { InklingLabelsInput } from '@kobato/inkling/labels/inkling-labels'
import type { CardPickerStore } from '@kobato/inkling/plugins/behaviour/card-picker-store'
import type { CardSelectionStore } from '@kobato/inkling/plugins/behaviour/card-selection-store'
import type { EmojiLocale } from '@kobato/inkling/plugins/behaviour/emoji-datasets'
import type { TKHandle } from '@kobato/inkling/plugins/behaviour/tk-handle'
import type { WordCountHandle } from '@kobato/inkling/plugins/behaviour/word-count-handle'
import type { CorePluginEntry } from '@kobato/inkling/plugins/core-plugin-list'
import type { ExternalControlAPI } from '@kobato/inkling/plugins/ExternalControlPlugin'
import type { HostIntegrationValueOptions } from '@kobato/inkling/tests/utils/host-integration-context'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import InklingComposerBase from '@kobato/inkling/components/InklingComposerBase'
import InklingEditor from '@kobato/inkling/components/InklingEditor'
import InklingSurface from '@kobato/inkling/components/InklingSurface'
import CardContext from '@kobato/inkling/context/CardContext'
import { useCardPickerStore } from '@kobato/inkling/context/CardPickerStoreContext'
import { useCardSelectionStore } from '@kobato/inkling/context/CardSelectionStoreContext'
import { TKHandleContext, useTKHandle } from '@kobato/inkling/context/TKHandleContext'
import { useWordCountHandle } from '@kobato/inkling/context/WordCountHandleContext'
import {
  DESELECT_CARD_COMMAND,
  EDIT_CARD_COMMAND,
  INSERT_CARD_COMMAND,
  SELECT_CARD_COMMAND,
} from '@kobato/inkling/plugins/behaviour/commands'
import { createTKHandle } from '@kobato/inkling/plugins/behaviour/tk-handle'
import { CARDLESS_CORE_PLUGINS } from '@kobato/inkling/plugins/cardless-core-plugins'
import { TEST_COMPOSER_NODES } from '@kobato/inkling/tests/utils/composer-nodes'
import { createHostIntegrationValue } from '@kobato/inkling/tests/utils/host-integration-context'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { LexicalNestedComposer } from '@lexical/react/LexicalNestedComposer'
import { act, cleanup, render } from '@testing-library/react'
import {
  $createParagraphNode,
  $getNodeByKey,
  $getRoot,
  $isParagraphNode,
  type CreateEditorArgs,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
} from 'lexical'
import { type ContextType, type ErrorInfo, type ReactNode } from 'react'
import { afterEach, expect } from 'vitest'

export interface ComposerKitOptions {
  nodes?: CreateEditorArgs['nodes']
  darkMode?: boolean
  hostIntegration?: HostIntegrationValueOptions
  labels?: InklingLabelsInput
  wordCountLanguage?: string
  emojiLocale?: EmojiLocale
  isEmojiEnabled?: boolean
  registerAPI?: (api: ExternalControlAPI | null) => void
  plugins?: readonly CorePluginEntry[]
  barePlugins?: readonly CorePluginEntry[]
  wrapper?: (tree: ReactNode) => ReactNode
}

export interface ComposerKitAddCardOptions {
  openInEditMode?: boolean
  openPicker?: boolean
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
  addCard: (createNode: () => LexicalNode, options?: ComposerKitAddCardOptions) => Promise<NodeKey>
  selectCard: (nodeKey: NodeKey, options?: { editing?: boolean }) => Promise<void>
  deselectCard: (nodeKey: NodeKey) => Promise<void>
  render: (children: ReactNode) => HTMLElement
  renderHook: <T>(callback: () => T) => ComposerRenderedHook<T>
  renderNestedEditor: (nestedEditor: LexicalEditor, children: ReactNode) => HTMLElement
  unmount: () => void
}

export const QUIET_PLUGINS: readonly CorePluginEntry[] = CARDLESS_CORE_PLUGINS.filter((entry) =>
  ['rich-text', 'history'].includes(entry.key),
)

const composerErrors: Error[] = []

const EMPTY_ERROR_INFO: ErrorInfo = {}

const NESTED_CARD_CONTEXT: ContextType<typeof CardContext> = {
  captionHasFocus: false,
  nodeKey: 'card-1',
  setCaptionHasFocus: () => undefined,
}

interface CapturedKit {
  editor: LexicalEditor | undefined
  cardSelectionStore: CardSelectionStore | undefined
  cardPickerStore: CardPickerStore | undefined
  wordCountHandle: WordCountHandle | undefined
  tkHandle: TKHandle | undefined
}

function EditorProbe({ onCapture }: { onCapture: (captured: CapturedKit) => void }) {
  const [editor] = useLexicalComposerContext()
  const cardSelectionStore = useCardSelectionStore()
  const cardPickerStore = useCardPickerStore()
  const wordCountHandle = useWordCountHandle()
  const tkHandle = useTKHandle()
  onCapture({ cardPickerStore, cardSelectionStore, editor, tkHandle, wordCountHandle })
  return null
}

afterEach(() => {
  cleanup()
  const recorded = [...composerErrors]
  composerErrors.length = 0
  expect(recorded).toEqual([])
})

function $placeCaretAtEndOfDocument(): void {
  const root = $getRoot()
  const last = root.getLastChild()
  if ($isParagraphNode(last)) {
    const boundary = last.getChildrenSize()
    last.select(boundary, boundary)
    return
  }
  const paragraph = $createParagraphNode()
  root.append(paragraph)
  paragraph.select(0, 0)
}

export async function renderInComposer({
  nodes = TEST_COMPOSER_NODES,
  darkMode = false,
  hostIntegration = {},
  labels,
  wordCountLanguage,
  emojiLocale,
  isEmojiEnabled,
  registerAPI,
  plugins,
  barePlugins,
  wrapper,
}: ComposerKitOptions = {}): Promise<ComposerKit> {
  if (plugins && barePlugins) {
    throw new Error('pass either plugins or barePlugins, not both')
  }
  if (barePlugins && registerAPI) {
    throw new Error('barePlugins owns the whole editor surface; registerAPI would be ignored')
  }
  if (plugins && registerAPI && !plugins.some((entry) => entry.key === 'external-control')) {
    throw new Error('registerAPI is consumed only by the external-control core plugin, which plugins omits')
  }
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
    editor: undefined,
    tkHandle: undefined,
    wordCountHandle: undefined,
  }

  let mountedChildren: ReactNode = null

  const buildTree = () => {
    const tree = (
      <InklingComposerBase
        cardConfig={hostIntegrationValue.cardConfig}
        darkMode={darkMode}
        dragScrollContainerSelector={hostIntegrationValue.dragScrollContainerSelector}
        emojiLocale={emojiLocale}
        fileUploader={hostIntegrationValue.fileUploader}
        initialEditorState={null}
        isEmojiEnabled={isEmojiEnabled}
        labels={labels}
        nodes={nodes}
        onError={composerOnError}
        wordCountLanguage={wordCountLanguage}
      >
        <EditorProbe
          onCapture={(probeCaptured) => {
            captured = probeCaptured
          }}
        />
        {barePlugins ? (
          <InklingSurface corePlugins={barePlugins} />
        ) : (
          <InklingEditor corePlugins={plugins} registerAPI={registerAPI} />
        )}
        <ComposerHost>{mountedChildren}</ComposerHost>
      </InklingComposerBase>
    )
    return wrapper ? wrapper(tree) : tree
  }

  const view = render(buildTree())

  const { cardPickerStore, cardSelectionStore, editor, tkHandle, wordCountHandle } = captured
  if (!editor || !cardSelectionStore || !cardPickerStore || !wordCountHandle || !tkHandle) {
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

  const addCard = (
    createNode: () => LexicalNode,
    { openInEditMode = false, openPicker = false }: ComposerKitAddCardOptions = {},
  ): Promise<NodeKey> =>
    act(async () => {
      let cardNode: LexicalNode | undefined
      await new Promise<void>((resolve, reject) => {
        editor.update(
          () => {
            try {
              cardNode = createNode()
              $placeCaretAtEndOfDocument()
              editor.dispatchCommand(INSERT_CARD_COMMAND, {
                cardNode,
                ...(openInEditMode ? { openInEditMode: true } : {}),
                ...(openPicker ? { openPicker: true } : {}),
              })
            } catch (error) {
              reject(error instanceof Error ? error : new Error(String(error)))
              throw error
            }
          },
          { onUpdate: () => resolve() },
        )
      })
      if (!cardNode) {
        throw new Error('the card factory did not produce a node')
      }
      const key = cardNode.getKey()
      const inserted = editor.getEditorState().read(() => $getNodeByKey(key) !== null)
      if (!inserted) {
        throw new Error('INSERT_CARD_COMMAND did not insert the card node')
      }
      return key
    })

  const selectCard = (nodeKey: NodeKey, { editing = false }: { editing?: boolean } = {}): Promise<void> =>
    act(async () => {
      editor.dispatchCommand(editing ? EDIT_CARD_COMMAND : SELECT_CARD_COMMAND, { cardKey: nodeKey })
      const { selectedCardKey } = cardSelectionStore.getState()
      if (selectedCardKey !== nodeKey) {
        throw new Error(
          `the ${editing ? 'edit' : 'select'} card command left selectedCardKey at ${String(selectedCardKey)}, expected ${nodeKey}`,
        )
      }
    })

  const deselectCard = (nodeKey: NodeKey): Promise<void> =>
    act(async () => {
      editor.dispatchCommand(DESELECT_CARD_COMMAND, { cardKey: nodeKey })
      editor.update(() => {
        $placeCaretAtEndOfDocument()
      })
      const { selectedCardKey } = cardSelectionStore.getState()
      if (selectedCardKey !== null) {
        throw new Error(`the deselect card command left selectedCardKey at ${selectedCardKey}`)
      }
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

  const renderNestedEditor = (nestedEditor: LexicalEditor, children: ReactNode): HTMLElement => {
    const tkHandle = createTKHandle()
    return setContent(
      <TKHandleContext.Provider value={tkHandle}>
        <CardContext.Provider value={NESTED_CARD_CONTEXT}>
          <LexicalNestedComposer initialEditor={nestedEditor}>{children}</LexicalNestedComposer>
        </CardContext.Provider>
      </TKHandleContext.Provider>,
    )
  }

  return {
    addCard,
    cardPickerStore,
    cardSelectionStore,
    deselectCard,
    editor,
    render: setContent,
    renderHook,
    renderNestedEditor,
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
