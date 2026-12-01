import type { FileUploader } from '@kobato/document/types/host-integration-config'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { normalizeInitialEditorState, type InklingInitialEditorState } from '@kobato/document/utils/initial-document'
import InklingComposer from '@kobato/inkling/components/InklingComposer'
import InklingErrorBoundary from '@kobato/inkling/components/InklingErrorBoundary'
import InklingCollaborationContext, {
  noopWebsocketProviderFactory,
  type LexicalProviderFactory,
} from '@kobato/inkling/context/InklingCollaborationContext'
import { useInklingHostEssentials } from '@kobato/inkling/context/InklingHostIntegrationContext'
import InklingUiPrefsContext from '@kobato/inkling/context/InklingUiPrefsContext'
import { useMediaUploader } from '@kobato/inkling/hooks/useMediaCardUpload'
import trackEvent from '@kobato/inkling/utils/analytics'
import { CollaborationPlugin } from '@lexical/react/LexicalCollaborationPlugin'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { render, waitFor } from '@testing-library/react'
import { useContext } from 'react'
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

describe('InklingComposer', function () {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders', () => {
    const { container } = render(
      <InklingComposer>
        <EditorTree />
      </InklingComposer>,
    )

    expect(container.querySelector('[contenteditable]')).toBeInTheDocument()
  })

  it('routes trackEvent through cardConfig.telemetry while mounted', () => {
    const telemetry = vi.fn()
    const { unmount } = render(
      <InklingComposer cardConfig={{ telemetry }}>
        <EditorTree />
      </InklingComposer>,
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
      <InklingComposer initialEditorState={stateWithText}>
        <EditorTree />
      </InklingComposer>,
    )

    expect(container.querySelector('[contenteditable]')).toHaveTextContent('hello')
  })

  it('injects an empty paragraph when initialEditorState has no root children', () => {
    const { container } = render(
      <InklingComposer initialEditorState={emptyRootState}>
        <EditorTree />
      </InklingComposer>,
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
      <InklingComposer>
        <FileUploadConsumer
          onUpload={(uploader) => {
            upload = uploader
          }}
        />
      </InklingComposer>,
    )

    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith(
      '<InklingComposer> requires a `fileUploader` prop object to be passed containing a `useFileUpload` custom hook',
    )
    await expect(upload!([])).resolves.toBeUndefined()
  })

  it('does not mutate the fileUploader prop object', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)

    const fileUploader = Object.freeze({ fileTypes: { image: { mimeTypes: ['image/png'] } } })

    expect(() =>
      render(
        <InklingComposer fileUploader={fileUploader}>
          <EditorTree />
        </InklingComposer>,
      ),
    ).not.toThrow()
    expect(fileUploader).toEqual({ fileTypes: { image: { mimeTypes: ['image/png'] } } })
    expect('useFileUpload' in fileUploader).toBe(false)
  })

  it('passes the normalized bootstrap state to the collaboration plugin in multiplayer', async () => {
    render(
      <InklingComposer
        enableMultiplayer
        initialEditorState={emptyRootState}
        multiplayerDocId="doc"
        multiplayerEndpoint="ws://localhost:1234"
      >
        <EditorTree />
      </InklingComposer>,
    )

    await waitFor(() => expect(CollaborationPlugin).toHaveBeenCalled())
    const pluginProps = vi.mocked(CollaborationPlugin).mock.calls[0][0]
    expect(typeof pluginProps.initialEditorState).toBe('string')
    const bootstrapState = unsafeCast<{ root: { children: Array<{ type: string }> } }>(
      JSON.parse(unsafeCast<string>(pluginProps.initialEditorState)),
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
      <InklingComposer
        enableMultiplayer
        multiplayerDebug={false}
        multiplayerDocId="doc"
        multiplayerEndpoint="ws://localhost:1234"
      >
        <FactoryConsumer
          onFactory={(created) => {
            factory = created
          }}
        />
      </InklingComposer>,
    )

    await waitFor(() => {
      expect(factory).toBeDefined()
      expect(factory).not.toBe(noopWebsocketProviderFactory)
    })
    if (!factory) {
      throw new Error('Expected InklingComposer to provide a websocket factory')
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
          <InklingComposer enableMultiplayer {...props}>
            content
          </InklingComposer>,
        ),
      ).toThrow('<InklingComposer> enableMultiplayer requires both multiplayerEndpoint and multiplayerDocId')
    },
  )

  it('serves the inert provider factory while multiplayer is disabled', () => {
    let factory: LexicalProviderFactory | undefined

    function FactoryConsumer({ onFactory }: { onFactory: (factory: LexicalProviderFactory) => void }) {
      onFactory(useContext(InklingCollaborationContext).createWebsocketProvider)
      return null
    }

    render(
      <InklingComposer>
        <FactoryConsumer
          onFactory={(created) => {
            factory = created
          }}
        />
      </InklingComposer>,
    )

    expect(factory).toBe(noopWebsocketProviderFactory)
    if (!factory) {
      throw new Error('Expected InklingComposer to provide a websocket factory')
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
      <InklingComposer
        fileUploader={{
          useFileUpload: () => ({ upload: () => Promise.resolve(undefined) }),
          fileTypes: {
            audio: 'junk',
            image: { mimeTypes: ['image/png'] },
            video: { mimeTypes: [42] },
          },
        }}
      >
        <FileUploaderConsumer
          onUploader={(uploader) => {
            captured = uploader
          }}
        />
      </InklingComposer>,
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
    const result = unsafeCast<string>(normalizeInitialEditorState(emptyRootState))

    expect(result).not.toBe(emptyRootState)
    const parsed = unsafeCast<{ root: { children: Array<{ type: string }> } }>(JSON.parse(result))
    expect(parsed.root.children).toHaveLength(1)
    expect(parsed.root.children[0].type).toBe('paragraph')
  })

  it('converts a serialized object to a JSON string without mutating it', () => {
    const fixture: unknown = JSON.parse(stateWithText)
    const serialized = unsafeCast<InklingInitialEditorState>(fixture)
    const result = normalizeInitialEditorState(serialized)

    expect(typeof result).toBe('string')
    expect(JSON.parse(unsafeCast<string>(result))).toEqual(fixture)
    expect(fixture).toEqual(JSON.parse(stateWithText))
  })

  it('repairs an empty-root serialized object without mutating it', () => {
    const fixture: unknown = JSON.parse(emptyRootState)
    const serialized = unsafeCast<{ root: { children: unknown[] } }>(fixture)
    const result = unsafeCast<string>(normalizeInitialEditorState(unsafeCast<InklingInitialEditorState>(fixture)))

    expect(serialized.root.children).toHaveLength(0)
    expect(unsafeCast<{ root: { children: Array<{ type: string }> } }>(JSON.parse(result)).root.children[0].type).toBe(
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

describe('InklingComposer — word-count language seam', () => {
  it('publishes the host UI locale into the UI-prefs context', () => {
    const seen: { wordCountLanguage?: string; emojiLocale?: string }[] = []
    render(
      <InklingComposer wordCountLanguage="zh-CN">
        <PrefsProbe onValue={(value) => seen.push(value)} />
        <EditorTree />
      </InklingComposer>,
    )

    expect(seen.at(-1)?.wordCountLanguage).toBe('zh-CN')
  })

  it('leaves the context language unset when the host names none', () => {
    const seen: { wordCountLanguage?: string; emojiLocale?: string }[] = []
    render(
      <InklingComposer>
        <PrefsProbe onValue={(value) => seen.push(value)} />
        <EditorTree />
      </InklingComposer>,
    )

    expect(seen.at(-1)?.wordCountLanguage).toBeUndefined()
  })
})

describe('InklingComposer — emoji locale seam', () => {
  it('publishes the host emoji locale into the UI-prefs context', () => {
    const seen: { wordCountLanguage?: string; emojiLocale?: string }[] = []
    render(
      <InklingComposer emojiLocale="zh-hant">
        <PrefsProbe onValue={(value) => seen.push(value)} />
        <EditorTree />
      </InklingComposer>,
    )

    expect(seen.at(-1)?.emojiLocale).toBe('zh-hant')
  })

  it('leaves the context emoji locale unset when the host names none', () => {
    const seen: { wordCountLanguage?: string; emojiLocale?: string }[] = []
    render(
      <InklingComposer>
        <PrefsProbe onValue={(value) => seen.push(value)} />
        <EditorTree />
      </InklingComposer>,
    )

    expect(seen.at(-1)?.emojiLocale).toBeUndefined()
  })
})
