import type { FileUploader } from '@kobato/document/types/host-integration-config'
import type { SerializedEditorState, SerializedParagraphNode, SerializedTextNode } from 'lexical'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import MINIMAL_NODES from '@kobato/document/nodes/MinimalNodes'
import { normalizeInitialEditorState, type InklingInitialEditorState } from '@kobato/document/utils/initial-document'
import { getRegisteredNodeMap } from '@kobato/document/utils/lexical-internals'
import InklingComposerBase from '@kobato/inkling/components/InklingComposerBase'
import InklingErrorBoundary from '@kobato/inkling/components/InklingErrorBoundary'
import InklingCollaborationContext, {
  noopWebsocketProviderFactory,
  type LexicalProviderFactory,
} from '@kobato/inkling/context/InklingCollaborationContext'
import { useInklingHostEssentials } from '@kobato/inkling/context/InklingHostIntegrationContext'
import InklingUiPrefsContext from '@kobato/inkling/context/InklingUiPrefsContext'
import { useMediaUploader } from '@kobato/inkling/hooks/useMediaCardUpload'
import { TEST_COMPOSER_NODES } from '@kobato/inkling/tests/utils/composer-nodes'
import trackEvent from '@kobato/inkling/utils/analytics'
import { CollaborationPlugin } from '@lexical/react/LexicalCollaborationPlugin'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { render, waitFor } from '@testing-library/react'
import { useContext, useEffect } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@lexical/react/LexicalCollaborationPlugin', () => ({
  CollaborationPlugin: vi.fn(() => null),
}))

function EditorTree() {
  return (
    <RichTextPlugin contentEditable={<ContentEditable />} ErrorBoundary={InklingErrorBoundary} placeholder={null} />
  )
}

const stateWithText = JSON.stringify({
  root: {
    children: [
      {
        children: [{ detail: 0, format: 0, mode: 'normal', style: '', text: 'hello', type: 'text', version: 1 }],
        direction: 'ltr',
        format: '',
        indent: 0,
        type: 'paragraph',
        version: 1,
      },
    ],
    direction: 'ltr',
    format: '',
    indent: 0,
    type: 'root',
    version: 1,
  },
})

const emptyRootState = JSON.stringify({
  root: { children: [], direction: null, format: '', indent: 0, type: 'root', version: 1 },
})

describe('InklingComposerBase', function () {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders with the minimal node set', () => {
    const { container } = render(
      <InklingComposerBase nodes={MINIMAL_NODES}>
        <EditorTree />
      </InklingComposerBase>,
    )

    expect(container.querySelector('[contenteditable]')).toBeInTheDocument()
  })

  it('boots from an initial state and serializes it back', () => {
    let serialized: SerializedEditorState | undefined

    function EditorStateConsumer() {
      const [editor] = useLexicalComposerContext()
      useEffect(() => {
        serialized = editor.getEditorState().toJSON()
      }, [editor])
      return null
    }

    const { container } = render(
      <InklingComposerBase nodes={MINIMAL_NODES} initialEditorState={stateWithText}>
        <EditorTree />
        <EditorStateConsumer />
      </InklingComposerBase>,
    )

    expect(container.querySelector('[contenteditable]')).toHaveTextContent('hello')
    expect(serialized).toBeDefined()
    const paragraph = testFixture<SerializedParagraphNode | undefined>(serialized?.root.children[0])
    expect(paragraph?.type).toBe('paragraph')
    const text = testFixture<SerializedTextNode | undefined>(paragraph?.children[0])
    expect(text).toMatchObject({ text: 'hello', type: 'extended-text' })
  })

  it('registers exactly the provided nodes — no card types leak in', () => {
    const registeredTypes: string[] = []

    function NodeMapConsumer() {
      const [editor] = useLexicalComposerContext()
      useEffect(() => {
        registeredTypes.push(...getRegisteredNodeMap(editor).keys())
      }, [editor])
      return null
    }

    render(
      <InklingComposerBase nodes={MINIMAL_NODES}>
        <EditorTree />
        <NodeMapConsumer />
      </InklingComposerBase>,
    )

    expect(registeredTypes).toContain('link')
    expect(registeredTypes).toContain('extended-text')
    expect(registeredTypes).not.toContain('codeblock')
    expect(registeredTypes).not.toContain('image')
    expect(registeredTypes).not.toContain('horizontalrule')
  })

  it('renders', () => {
    const { container } = render(
      <InklingComposerBase nodes={TEST_COMPOSER_NODES}>
        <EditorTree />
      </InklingComposerBase>,
    )

    expect(container.querySelector('[contenteditable]')).toBeInTheDocument()
  })

  it('routes trackEvent through cardConfig.telemetry while mounted', () => {
    const telemetry = vi.fn()
    const { unmount } = render(
      <InklingComposerBase cardConfig={{ telemetry }} nodes={TEST_COMPOSER_NODES}>
        <EditorTree />
      </InklingComposerBase>,
    )

    trackEvent('test-event', { foo: 'bar' })
    expect(telemetry).toHaveBeenCalledWith('test-event', { foo: 'bar' })

    telemetry.mockClear()
    unmount()
    trackEvent('test-event')
    expect(telemetry).not.toHaveBeenCalled()
  })

  it('accepts initialEditorState prop', () => {
    const { container } = render(
      <InklingComposerBase initialEditorState={stateWithText} nodes={TEST_COMPOSER_NODES}>
        <EditorTree />
      </InklingComposerBase>,
    )

    expect(container.querySelector('[contenteditable]')).toHaveTextContent('hello')
  })

  it('injects an empty paragraph when initialEditorState has no root children', () => {
    const { container } = render(
      <InklingComposerBase initialEditorState={emptyRootState} nodes={TEST_COMPOSER_NODES}>
        <EditorTree />
      </InklingComposerBase>,
    )

    const editable = container.querySelector('[contenteditable]')
    expect(editable).toBeInTheDocument()
    expect(editable!.querySelector('p')).toBeInTheDocument()
  })

  it('logs a warning and installs a no-op uploader when fileUploader.useFileUpload is missing', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    let upload: ((files: FileList | File[]) => Promise<unknown>) | undefined

    function FileUploadConsumer({
      onUpload,
    }: {
      onUpload: (upload: (files: FileList | File[]) => Promise<unknown>) => void
    }) {
      const uploader = useMediaUploader('image')
      onUpload(uploader.upload)
      return null
    }

    render(
      <InklingComposerBase nodes={TEST_COMPOSER_NODES}>
        <FileUploadConsumer
          onUpload={(uploader) => {
            upload = uploader
          }}
        />
      </InklingComposerBase>,
    )

    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith(
      '<InklingComposerBase> requires a `fileUploader` prop object to be passed containing a `useFileUpload` custom hook',
    )
    await expect(upload!([])).resolves.toBeUndefined()
  })

  it('does not mutate the fileUploader prop object', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)

    const fileUploader = Object.freeze({ fileTypes: { image: { mimeTypes: ['image/png'] } } })

    expect(() =>
      render(
        <InklingComposerBase fileUploader={fileUploader} nodes={TEST_COMPOSER_NODES}>
          <EditorTree />
        </InklingComposerBase>,
      ),
    ).not.toThrow()
    expect(fileUploader).toEqual({ fileTypes: { image: { mimeTypes: ['image/png'] } } })
    expect('useFileUpload' in fileUploader).toBe(false)
  })

  it('passes the normalized bootstrap state to the collaboration plugin in multiplayer', async () => {
    render(
      <InklingComposerBase
        enableMultiplayer
        initialEditorState={emptyRootState}
        multiplayerDocId="doc"
        multiplayerEndpoint="ws://localhost:1234"
        nodes={TEST_COMPOSER_NODES}
      >
        <EditorTree />
      </InklingComposerBase>,
    )

    await waitFor(() => expect(CollaborationPlugin).toHaveBeenCalled())
    const pluginProps = vi.mocked(CollaborationPlugin).mock.calls[0][0]
    expect(typeof pluginProps.initialEditorState).toBe('string')
    const bootstrapState = testFixture<{ root: { children: Array<{ type: string }> } }>(
      JSON.parse(testFixture<string>(pluginProps.initialEditorState)),
    )
    expect(bootstrapState.root.children).toHaveLength(1)
    expect(bootstrapState.root.children[0].type).toBe('paragraph')
  })

  it('exposes a websocket provider factory returning the methods Lexical requires', async () => {
    let factory: LexicalProviderFactory | undefined

    function FactoryConsumer({ onFactory }: { onFactory: (factory: LexicalProviderFactory) => void }) {
      const { createWebsocketProvider } = useContext(InklingCollaborationContext)
      onFactory(createWebsocketProvider)
      return null
    }

    render(
      <InklingComposerBase
        enableMultiplayer
        multiplayerDebug={false}
        multiplayerDocId="doc"
        multiplayerEndpoint="ws://localhost:1234"
        nodes={TEST_COMPOSER_NODES}
      >
        <FactoryConsumer
          onFactory={(created) => {
            factory = created
          }}
        />
      </InklingComposerBase>,
    )

    await waitFor(() => {
      expect(factory).toBeDefined()
      expect(factory).not.toBe(noopWebsocketProviderFactory)
    })
    if (!factory) {
      throw new Error('Expected InklingComposerBase to provide a websocket factory')
    }

    const provider = factory('card-1', new Map())
    expect(provider.awareness).toBeDefined()
    expect(typeof provider.connect).toBe('function')
    expect(typeof provider.disconnect).toBe('function')
    expect(typeof provider.on).toBe('function')
    expect(typeof provider.off).toBe('function')
    provider.disconnect()
  })

  it.each([{ multiplayerEndpoint: 'ws://localhost:1234' }, { multiplayerDocId: 'doc' }])(
    'rejects invalid multiplayer configuration at the composer boundary',
    (props) => {
      expect(() =>
        render(
          <InklingComposerBase enableMultiplayer nodes={TEST_COMPOSER_NODES} {...props}>
            content
          </InklingComposerBase>,
        ),
      ).toThrow('<InklingComposerBase> enableMultiplayer requires both multiplayerEndpoint and multiplayerDocId')
    },
  )

  it('serves the inert provider factory while multiplayer is disabled', () => {
    let factory: LexicalProviderFactory | undefined

    function FactoryConsumer({ onFactory }: { onFactory: (factory: LexicalProviderFactory) => void }) {
      onFactory(useContext(InklingCollaborationContext).createWebsocketProvider)
      return null
    }

    render(
      <InklingComposerBase nodes={TEST_COMPOSER_NODES}>
        <FactoryConsumer
          onFactory={(created) => {
            factory = created
          }}
        />
      </InklingComposerBase>,
    )

    expect(factory).toBe(noopWebsocketProviderFactory)
    if (!factory) {
      throw new Error('Expected InklingComposerBase to provide a websocket factory')
    }
    const provider = factory('card-1', new Map())
    expect(provider.awareness.getLocalState()).toBeNull()
    expect(() => provider.disconnect()).not.toThrow()
  })

  it('drops fileTypes entries whose shape consumers cannot read', () => {
    let captured: FileUploader | undefined

    function FileUploaderConsumer({ onUploader }: { onUploader: (uploader: FileUploader) => void }) {
      onUploader(useInklingHostEssentials().fileUploader)
      return null
    }

    render(
      <InklingComposerBase
        fileUploader={{
          useFileUpload: () => ({ upload: () => Promise.resolve(undefined) }),
          fileTypes: {
            audio: 'junk',
            image: { mimeTypes: ['image/png'] },
            video: { mimeTypes: [42] },
          },
        }}
        nodes={TEST_COMPOSER_NODES}
      >
        <FileUploaderConsumer
          onUploader={(uploader) => {
            captured = uploader
          }}
        />
      </InklingComposerBase>,
    )

    expect(captured!.fileTypes).toEqual({ image: { mimeTypes: ['image/png'] } })
  })
})

describe('normalizeInitialEditorState', () => {
  it('returns null and undefined unchanged', () => {
    expect(normalizeInitialEditorState(null)).toBeNull()
    expect(normalizeInitialEditorState(undefined)).toBeUndefined()
  })

  it('returns a non-empty JSON string unchanged', () => {
    expect(normalizeInitialEditorState(stateWithText)).toBe(stateWithText)
  })

  it('repairs an empty-root JSON string with a fallback paragraph', () => {
    const result = testFixture<string>(normalizeInitialEditorState(emptyRootState))

    expect(result).not.toBe(emptyRootState)
    const parsed = testFixture<{ root: { children: Array<{ type: string }> } }>(JSON.parse(result))
    expect(parsed.root.children).toHaveLength(1)
    expect(parsed.root.children[0].type).toBe('paragraph')
  })

  it('converts a serialized object to a JSON string without mutating it', () => {
    const parsedFixture: unknown = JSON.parse(stateWithText)
    const serialized = testFixture<InklingInitialEditorState>(parsedFixture)
    const result = normalizeInitialEditorState(serialized)

    expect(typeof result).toBe('string')
    expect(JSON.parse(testFixture<string>(result))).toEqual(parsedFixture)
    expect(parsedFixture).toEqual(JSON.parse(stateWithText))
  })

  it('repairs an empty-root serialized object without mutating it', () => {
    const parsedFixture: unknown = JSON.parse(emptyRootState)
    const serialized = testFixture<{ root: { children: unknown[] } }>(parsedFixture)
    const result = testFixture<string>(
      normalizeInitialEditorState(testFixture<InklingInitialEditorState>(parsedFixture)),
    )

    expect(serialized.root.children).toHaveLength(0)
    expect(testFixture<{ root: { children: Array<{ type: string }> } }>(JSON.parse(result)).root.children[0].type).toBe(
      'paragraph',
    )
  })

  it('throws on malformed JSON', () => {
    expect(() => normalizeInitialEditorState('{not json')).toThrow()
  })
})

function PrefsProbe({ onValue }: { onValue: (value: { wordCountLanguage?: string; emojiLocale?: string }) => void }) {
  const prefs = useContext(InklingUiPrefsContext)
  onValue(prefs)
  return null
}

describe('InklingComposerBase — word-count language seam', () => {
  it('publishes the host UI locale into the UI-prefs context', () => {
    const seen: { wordCountLanguage?: string; emojiLocale?: string }[] = []
    render(
      <InklingComposerBase nodes={TEST_COMPOSER_NODES} wordCountLanguage="zh-CN">
        <PrefsProbe onValue={(value) => seen.push(value)} />
        <EditorTree />
      </InklingComposerBase>,
    )

    expect(seen.at(-1)?.wordCountLanguage).toBe('zh-CN')
  })

  it('leaves the context language unset when the host names none', () => {
    const seen: { wordCountLanguage?: string; emojiLocale?: string }[] = []
    render(
      <InklingComposerBase nodes={TEST_COMPOSER_NODES}>
        <PrefsProbe onValue={(value) => seen.push(value)} />
        <EditorTree />
      </InklingComposerBase>,
    )

    expect(seen.at(-1)?.wordCountLanguage).toBeUndefined()
  })
})

describe('InklingComposerBase — emoji locale seam', () => {
  it('publishes the host emoji locale into the UI-prefs context', () => {
    const seen: { wordCountLanguage?: string; emojiLocale?: string }[] = []
    render(
      <InklingComposerBase emojiLocale="zh-hant" nodes={TEST_COMPOSER_NODES}>
        <PrefsProbe onValue={(value) => seen.push(value)} />
        <EditorTree />
      </InklingComposerBase>,
    )

    expect(seen.at(-1)?.emojiLocale).toBe('zh-hant')
  })

  it('leaves the context emoji locale unset when the host names none', () => {
    const seen: { wordCountLanguage?: string; emojiLocale?: string }[] = []
    render(
      <InklingComposerBase nodes={TEST_COMPOSER_NODES}>
        <PrefsProbe onValue={(value) => seen.push(value)} />
        <EditorTree />
      </InklingComposerBase>,
    )

    expect(seen.at(-1)?.emojiLocale).toBeUndefined()
  })
})
