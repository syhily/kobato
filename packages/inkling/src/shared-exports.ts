import { APP_VERSION } from '@kobato/base/distribution/app'

export type { Transformer } from '@lexical/markdown'
export type { EditorState, LexicalEditor, SerializedEditorState } from 'lexical'

export type { InklingComposableEditorProps } from '@kobato/inkling/components/InklingComposableEditor'
export type { InklingInitialEditorState } from '@kobato/inkling/components/InklingComposerBase'
export type { InklingSurfaceProps } from '@kobato/inkling/components/InklingSurface'
export type { ExternalControlAPI } from '@kobato/inkling/plugins/ExternalControlPlugin'

export type {
  BookmarkEmbedOptions,
  BookmarkEmbedResponse,
  CardConfig,
  FileUploader,
  FileUploaderInput,
  GifSettings,
  ImageLibrarySettings,
  LibraryImageItem,
  LibrarySettings,
  LinkingSettings,
  MathSettings,
  SnippetItem,
  SnippetSettings,
  UploadSettings,
} from '@kobato/inkling/context/InklingHostIntegrationContext'
export type { ListOptionItem, SearchResult } from '@kobato/inkling/hooks/useSearchLinks'

export { DEFAULT_LABELS } from '@kobato/inkling/labels/inkling-labels'
export type { InklingHostMenuLabelKey, InklingLabels, InklingLabelsInput } from '@kobato/inkling/labels/inkling-labels'

export { createLibraryBrowser } from '@kobato/inkling/services/library-browser'
export type {
  LibraryBrowser,
  LibraryBrowserIntent,
  LibraryBrowserSnapshot,
  LibraryScheduler,
} from '@kobato/inkling/services/library-browser'

export { default as InklingComposableEditor } from '@kobato/inkling/components/InklingComposableEditor'
export { default as InklingHostComposer } from '@kobato/inkling/components/InklingHostComposer'
export type { InklingHostComposerProps } from '@kobato/inkling/components/InklingHostComposer'
export { default as InklingSurface } from '@kobato/inkling/components/InklingSurface'
export {
  InklingHostProvider,
  useInklingHost,
  useInklingI18n,
  useInklingTheme,
} from '@kobato/inkling/context/InklingHostContext'
export type {
  InklingHostProviderProps,
  InklingHostValue,
  InklingResolvedTheme,
  InklingTranslate,
  InklingTranslateParams,
} from '@kobato/inkling/context/InklingHostContext'
export { CARDLESS_CORE_PLUGINS } from '@kobato/inkling/plugins/cardless-core-plugins'
export { CORE_PLUGINS, default as CorePlugins } from '@kobato/inkling/plugins/CorePlugins'
export type { CorePluginEntry, CorePluginScope } from '@kobato/inkling/plugins/core-plugin-list'
export { default as RestrictContentPlugin } from '@kobato/inkling/plugins/RestrictContentPlugin'

export { useCardPicker } from '@kobato/inkling/hooks/useCardPicker'
export type { CardPickerHandle } from '@kobato/inkling/hooks/useCardPicker'
export { registerCardPicker } from '@kobato/inkling/nodes/cards/host-card-registry'
export type { CardPickerRenderProps, HostCardPickerSpec } from '@kobato/inkling/nodes/cards/host-card-registry'
export { blockQuoteAsideCycle } from '@kobato/inkling/hooks/block-quote-aside-cycle'
export { useEditorBodyReset } from '@kobato/inkling/hooks/use-editor-body-reset'
export type { EditorSurfaceHandle, UseEditorSurfaceArgs } from '@kobato/inkling/hooks/use-editor-surface'
export { useEditorSurface } from '@kobato/inkling/hooks/use-editor-surface'
export { loadInklingLabels } from '@kobato/inkling/labels/load-inkling-labels'
export { excludeBaseNodes } from '@kobato/inkling/nodes/exclude-base-nodes'
export { useCardChrome } from '@kobato/inkling/hooks/useCardChrome'
export type { CardChrome } from '@kobato/inkling/hooks/useCardChrome'
export type { CardWriteOptions } from '@kobato/inkling/hooks/useCardWriter'
export { CardActionToolbar } from '@kobato/inkling/components/ui/CardActionToolbar'
export type { CardActionToolbarProps, CardToolbarItem } from '@kobato/inkling/components/ui/CardActionToolbar'
export {
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_EDITOR,
  COMMAND_PRIORITY_HIGH,
  COMMAND_PRIORITY_LOW,
  COMMAND_PRIORITY_NORMAL,
} from 'lexical'

export { default as FocusModePlugin } from '@kobato/inkling/plugins/FocusModePlugin'
export { FOCUS_ACTIVE_ATTRIBUTE, FOCUS_MODE_CLASS } from '@kobato/inkling/plugins/behaviour/focus-mode'
export { default as BASIC_NODES } from '@kobato/inkling/nodes/BasicNodes'
export { default as MINIMAL_NODES } from '@kobato/inkling/nodes/MinimalNodes'
export { BASIC_TRANSFORMERS, MINIMAL_TRANSFORMERS } from '@kobato/inkling/markdown/transformers-core'

export const version = APP_VERSION
