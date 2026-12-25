import type {
  CardConfig,
  FileUploader,
  FileUploaderInput,
  GifSettings,
  LinkingSettings,
  ListOptionItem,
  SearchResult,
  SnippetItem,
  SnippetSettings,
  UploadSettings,
} from '@kobato/document/types/host-integration-config'
import type { InklingInitialEditorState } from '@kobato/document/utils/initial-document'
import type { InklingComposableEditorProps } from '@kobato/inkling/components/InklingComposableEditor'
import type { InklingEditorProps } from '@kobato/inkling/components/InklingEditor'
import type { InklingHostComposerProps } from '@kobato/inkling/components/InklingHostComposer'
import type { InklingNestedComposerProps } from '@kobato/inkling/components/InklingNestedComposer'
import type { InklingSurfaceProps } from '@kobato/inkling/components/InklingSurface'
import type { ExternalControlAPI } from '@kobato/inkling/plugins/ExternalControlPlugin'
import type { Transformer } from '@lexical/markdown'
import type { LexicalEditor, SerializedEditorState } from 'lexical'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { BASIC_TRANSFORMERS } from '@kobato/document/markdown/transformers-core'
import BASIC_NODES from '@kobato/document/nodes/BasicNodes'
import InklingComposableEditor from '@kobato/inkling/components/InklingComposableEditor'
import InklingEditor from '@kobato/inkling/components/InklingEditor'
import InklingHostComposer from '@kobato/inkling/components/InklingHostComposer'
import InklingNestedComposer from '@kobato/inkling/components/InklingNestedComposer'
import InklingSurface from '@kobato/inkling/components/InklingSurface'
import { CORE_PLUGINS } from '@kobato/inkling/plugins/CorePlugins'
import DefaultFeaturePlugins from '@kobato/inkling/plugins/DefaultFeaturePlugins'
import { ORDERED_LIST } from '@lexical/markdown'

declare const nestedEditor: LexicalEditor
declare const serializedState: SerializedEditorState
declare const handleChange: (editorState: SerializedEditorState) => void
declare const handleApi: (api: ExternalControlAPI | null) => void

const customTransformers: readonly Transformer[] = [ORDERED_LIST, ...BASIC_TRANSFORMERS]

const _stateFromString: InklingInitialEditorState =
  '{"root":{"children":[],"direction":null,"format":"","indent":0,"type":"root","version":1}}'
const _stateFromObject: InklingInitialEditorState = serializedState
const _stateFromNull: InklingInitialEditorState = null
const _stateFromInitializer: InklingInitialEditorState = () => undefined

const _hostComposerProps: InklingHostComposerProps = {
  fileUploader: { fileTypes: { image: { mimeTypes: ['image/png'] } } },
  initialEditorState: serializedState,
  nodes: BASIC_NODES,
}

const _hostComposer = (
  <InklingHostComposer initialEditorState={serializedState} nodes={BASIC_NODES} onError={(_error) => undefined}>
    {null}
  </InklingHostComposer>
)

const _composableEditorProps: InklingComposableEditorProps = {
  corePlugins: CORE_PLUGINS,
  markdownTransformers: customTransformers,
  onChange: handleChange,
  registerAPI: handleApi,
}

const _composableEditor = (
  <InklingComposableEditor
    corePlugins={CORE_PLUGINS}
    markdownTransformers={customTransformers}
    onChange={handleChange}
    placeholderText="Start writing"
    registerAPI={handleApi}
  />
)

const _editorProps: InklingEditorProps = { onChange: handleChange, readOnly: true }

const _editor = <InklingEditor onChange={handleChange} registerAPI={handleApi} />

const nestedComposerPropsLiteral = {
  initialEditor: nestedEditor,
  skipEditableListener: true,
}
const _nestedComposerProps: InklingNestedComposerProps =
  testFixture<InklingNestedComposerProps>(nestedComposerPropsLiteral)

const _nestedComposer = (
  <InklingNestedComposer {...testFixture<InklingNestedComposerProps>(nestedComposerPropsLiteral)}>
    {null}
  </InklingNestedComposer>
)

const _surfaceProps: InklingSurfaceProps = { corePlugins: CORE_PLUGINS, onChange: handleChange, readOnly: true }

const _customSurface = (
  <InklingHostComposer initialEditorState={serializedState} nodes={BASIC_NODES} onError={(_error) => undefined}>
    <InklingSurface corePlugins={CORE_PLUGINS} onChange={handleChange} placeholderText="Start writing">
      <DefaultFeaturePlugins />
    </InklingSurface>
  </InklingHostComposer>
)

// @ts-expect-error - node lists must contain Lexical node classes or replacements
const _invalidNodes = <InklingHostComposer nodes={[42]} />

// @ts-expect-error - markdown transformers must be Lexical Transformers
const _invalidTransformer = <InklingComposableEditor markdownTransformers={[{ notATransformer: true }]} />

// @ts-expect-error - onChange receives a SerializedEditorState, not a string
const _wrongCallback = <InklingEditor onChange={(_state: string) => undefined} />

// @ts-expect-error - InklingSurface onChange receives a SerializedEditorState, not a string
const _wrongSurfaceCallback = <InklingSurface onChange={(_state: string) => undefined} />

const gifSettings: GifSettings = {
  klipy: { apiKey: 'key', contentFilter: 'high' },
  tenor: { googleApiKey: 'key', contentFilter: 'medium' },
}
const snippetItems: SnippetItem[] = [{ name: 'welcome', value: '{"root":{}}' }]
const snippetSettings: SnippetSettings = {
  snippets: snippetItems,
  createSnippet: ({ name: _name, value: _value }) => undefined,
  deleteSnippet: async ({ name: _name }) => undefined,
}
const linkingSettings: LinkingSettings = {
  fetchAutocompleteLinks: () => Promise.resolve(undefined),
  fetchEmbed: (href) =>
    Promise.resolve({
      url: href,
      metadata: { author: '', icon: '', title: '', description: '', publisher: '', thumbnail: '' },
    }),
  searchLinks: (term) => Promise.resolve(term ? [] : undefined),
  siteUrl: 'https://example.com',
}
const uploadSettings: UploadSettings = { image: { allowedWidths: ['regular'] }, pinturaConfig: {} }

const _searchResult: SearchResult = { label: 'Pages', items: [{ title: 'Home', url: 'https://example.com' }] }
const _listOption: ListOptionItem = {
  label: 'Home',
  value: 'https://example.com',
  Icon: () => null,
  highlight: false,
  type: 'url',
}

const fileUploader: FileUploader = {
  useFileUpload: () => ({ upload: () => Promise.resolve(undefined) }),
  fileTypes: { image: { mimeTypes: ['image/png'] } },
}
const _fileUploaderInput: FileUploaderInput = { fileTypes: { image: { mimeTypes: ['image/png'] } } }

const cardConfig: CardConfig = {
  ...gifSettings,
  ...linkingSettings,
  ...snippetSettings,
  ...uploadSettings,
}
const _hostComposerWithConfig = (
  <InklingHostComposer cardConfig={cardConfig} fileUploader={fileUploader} nodes={BASIC_NODES}>
    {null}
  </InklingHostComposer>
)

// @ts-expect-error - unknown cardConfig keys are rejected by the closed type
const _hostComposerWithUnknownKey = <InklingHostComposer cardConfig={{ membersEnabled: true }} />
