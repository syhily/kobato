import type { CardConfig, FileUploader, FileUploaderInput } from '@kobato/document/types/host-integration-config'

import { type InklingInitialEditorState, normalizeInitialEditorState } from '@kobato/document/utils/initial-document'
import { LexicalCollaboration } from '@lexical/react/LexicalCollaborationContext'
import { LexicalExtensionComposer } from '@lexical/react/LexicalExtensionComposer'
import { type CreateEditorArgs } from 'lexical'
import { type ErrorInfo, type ReactNode, lazy, Suspense, useEffect, useMemo, useState } from 'react'

import type { EmojiLocale } from '../plugins/behaviour/emoji-datasets'

import { ComposerHandlesProvider } from '../context/ComposerHandlesProvider'
import InklingCollaborationContext, { noopWebsocketProviderFactory } from '../context/InklingCollaborationContext'
import { InklingHostIntegrationProvider } from '../context/InklingHostIntegrationContext'
import InklingUiPrefsContext from '../context/InklingUiPrefsContext'
import { useCollaborationProviderFactory } from '../hooks/useCollaborationProviderFactory'
import { resolveLabels, type InklingLabelsInput } from '../labels/inkling-labels'
import { requireMultiplayerConfig } from '../services/multiplayer-config'
import { setTelemetryHandler } from '../utils/analytics'
import { normalizeFileUploader } from '../utils/file-uploader'
import { buildInklingRootExtension } from './inkling-root-extension'

const LazyCollaborationPlugin = lazy(() => import('./InklingCollaborationPlugin'))

function defaultOnError(error: unknown, _info?: ErrorInfo) {
  if (import.meta.env.DEV) {
    console.error(error)
  }
}

export interface InklingComposerProps {
  initialEditorState?: InklingInitialEditorState
  nodes: CreateEditorArgs['nodes']
  onError?: (error: unknown, info?: ErrorInfo) => void
  fileUploader?: FileUploaderInput
  cardConfig?: CardConfig
  darkMode?: boolean
  enableMultiplayer?: boolean
  isTKEnabled?: boolean
  isEmojiEnabled?: boolean

  codeEditor?: 'rich' | 'plain'
  wordCountLanguage?: string
  emojiLocale?: EmojiLocale
  labels?: InklingLabelsInput
  multiplayerEndpoint?: string
  multiplayerDebug?: boolean
  multiplayerDocId?: string
  multiplayerUsername?: string
  dragScrollContainerSelector?: string
  children?: ReactNode
}

const InklingComposerBase = ({
  initialEditorState,
  nodes,
  onError = defaultOnError,
  fileUploader = {},
  cardConfig = {},
  darkMode = false,
  enableMultiplayer = false,
  isTKEnabled,
  isEmojiEnabled,
  codeEditor,
  wordCountLanguage,
  emojiLocale,
  labels,
  multiplayerEndpoint,
  multiplayerDebug = true,
  multiplayerDocId,
  multiplayerUsername,
  dragScrollContainerSelector,
  children,
}: InklingComposerProps) => {
  if (enableMultiplayer) {
    requireMultiplayerConfig(multiplayerEndpoint, multiplayerDocId)
  }

  const normalizedInitialEditorState = useMemo(
    () => normalizeInitialEditorState(initialEditorState),
    [initialEditorState],
  )

  const [rootExtension] = useState(() =>
    buildInklingRootExtension({
      nodes,
      onError: (error: Error) => onError(error),

      initialEditorState: enableMultiplayer ? null : normalizedInitialEditorState,
    }),
  )

  const normalizedFileUploader = useMemo<FileUploader>(() => normalizeFileUploader(fileUploader), [fileUploader])

  const createWebsocketProvider = useCollaborationProviderFactory({
    enabled: enableMultiplayer,
    endpoint: multiplayerEndpoint,
    docId: multiplayerDocId,
    debug: multiplayerDebug,
  })

  useEffect(() => setTelemetryHandler(cardConfig.telemetry), [cardConfig.telemetry])
  const hostIntegrationValue = useMemo(
    () => ({
      fileUploader: normalizedFileUploader,
      cardConfig,
      onError,
      dragScrollContainerSelector,
    }),
    [normalizedFileUploader, cardConfig, onError, dragScrollContainerSelector],
  )
  const collaborationValue = useMemo(
    () => ({ createWebsocketProvider: createWebsocketProvider ?? noopWebsocketProviderFactory }),
    [createWebsocketProvider],
  )
  const uiPrefsValue = useMemo(
    () => ({
      darkMode,
      isTKEnabled,
      isEmojiEnabled,
      codeEditor,

      wordCountLanguage,
      emojiLocale,

      labels: resolveLabels(labels),
    }),
    [darkMode, isTKEnabled, isEmojiEnabled, codeEditor, wordCountLanguage, emojiLocale, labels],
  )

  return (
    <ComposerHandlesProvider>
      <InklingHostIntegrationProvider value={hostIntegrationValue}>
        <InklingCollaborationContext.Provider value={collaborationValue}>
          <InklingUiPrefsContext.Provider value={uiPrefsValue}>
            <LexicalCollaboration>
              <LexicalExtensionComposer extension={rootExtension} contentEditable={null}>
                {enableMultiplayer && createWebsocketProvider ? (
                  <Suspense fallback={null}>
                    <LazyCollaborationPlugin
                      initialEditorState={normalizedInitialEditorState}
                      providerFactory={createWebsocketProvider}
                      username={multiplayerUsername}
                    />
                  </Suspense>
                ) : null}
                {children}
              </LexicalExtensionComposer>
            </LexicalCollaboration>
          </InklingUiPrefsContext.Provider>
        </InklingCollaborationContext.Provider>
      </InklingHostIntegrationProvider>
    </ComposerHandlesProvider>
  )
}

export default InklingComposerBase
