import type { SerializedAudioNode } from '@kobato/document/nodes/AudioNode'
import type { SerializedMarkdownNode } from '@kobato/document/nodes/base/nodes/markdown/MarkdownNode'
import type { SerializedBookmarkNode } from '@kobato/document/nodes/BookmarkNode'
import type { SerializedButtonNode } from '@kobato/document/nodes/ButtonNode'
import type { SerializedCalloutNode } from '@kobato/document/nodes/CalloutNode'
import type { SerializedFileNode } from '@kobato/document/nodes/FileNode'
import type { SerializedGalleryNode } from '@kobato/document/nodes/GalleryNode'
import type { SerializedHtmlNode } from '@kobato/document/nodes/HtmlNode'
import type { SerializedImageNode } from '@kobato/document/nodes/ImageNode'
import type { SerializedToggleNode } from '@kobato/document/nodes/ToggleNode'
import type { SerializedVideoNode } from '@kobato/document/nodes/VideoNode'
import type { SerializedEditorState } from 'lexical'

import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { lexicalStateToMarkdown, markdownToLexicalState } from '@kobato/document/markdown/round-trip'
import { generateDecoratorNode } from '@kobato/document/nodes/base/generate-decorator-node'
import { defineCard, type HostCard } from '@kobato/document/nodes/cards/host-cards'
import { getHostCardNodes } from '@kobato/inkling/nodes/cards/host-card-nodes'
import { createHeadlessEditor } from '@lexical/headless'
import { $getRoot } from 'lexical'
import { describe, expect, it } from 'vitest'
import z from 'zod'

const hostFenceSchema = z.object({ src: verbatimStringSchema })

function inklingCard(card: string, data: Record<string, unknown>) {
  return '```inkling:' + card + '\n' + JSON.stringify(data) + '\n```'
}

describe('Markdown round-trip for decorator cards', function () {
  it('round-trips an image card', function () {
    const markdown = '![A mountain](https://example.com/mountain.jpg)'
    const state = markdownToLexicalState(markdown)

    const root = state.root
    expect(root.children).toHaveLength(1)

    const imageNode = testFixture<SerializedImageNode>(root.children[0])
    expect(imageNode.type).toBe('image')
    expect(imageNode.src).toBe('https://example.com/mountain.jpg')
    expect(imageNode.alt).toBe('A mountain')

    const exported = lexicalStateToMarkdown(state)
    expect(exported.trim()).toBe(markdown)
  })

  it('round-trips an html card', function () {
    const markdown = inklingCard('html', { html: '<iframe src="https://example.com"></iframe>' })
    const state = markdownToLexicalState(markdown)

    const node = testFixture<SerializedHtmlNode>(state.root.children[0])
    expect(node.type).toBe('html')
    expect(node.html).toBe('<iframe src="https://example.com"></iframe>')

    const exported = lexicalStateToMarkdown(state)
    expect(exported.trim()).toBe(markdown)
  })

  it('round-trips a file card', function () {
    const markdown = inklingCard('file', {
      src: 'https://example.com/report.pdf',
      fileName: 'report.pdf',
      fileCaption: 'Q3 report',
    })
    const state = markdownToLexicalState(markdown)

    const node = testFixture<SerializedFileNode>(state.root.children[0])
    expect(node.type).toBe('file')
    expect(node.src).toBe('https://example.com/report.pdf')
    expect(node.fileName).toBe('report.pdf')
    expect(node.fileCaption).toBe('Q3 report')

    const exported = lexicalStateToMarkdown(state)
    expect(exported.trim()).toBe(markdown)
  })

  it('round-trips a button card', function () {
    const markdown = inklingCard('button', {
      buttonUrl: 'https://example.com',
      buttonText: 'Click me',
    })
    const state = markdownToLexicalState(markdown)

    const node = testFixture<SerializedButtonNode>(state.root.children[0])
    expect(node.type).toBe('button')
    expect(node.buttonUrl).toBe('https://example.com')
    expect(node.buttonText).toBe('Click me')

    const exported = lexicalStateToMarkdown(state)
    expect(exported.trim()).toBe(markdown)
  })

  it('round-trips an audio card', function () {
    const markdown = inklingCard('audio', {
      src: 'https://example.com/audio.mp3',
      caption: 'Podcast episode',
    })
    const state = markdownToLexicalState(markdown)

    const node = testFixture<SerializedAudioNode>(state.root.children[0])
    expect(node.type).toBe('audio')
    expect(node.src).toBe('https://example.com/audio.mp3')
    expect(node.title).toBe('Podcast episode')

    const exported = lexicalStateToMarkdown(state)
    expect(exported.trim()).toBe(markdown)
  })

  it('round-trips a video card', function () {
    const markdown = inklingCard('video', {
      src: 'https://example.com/video.mp4',
      caption: 'Demo video',
      thumbnailSrc: 'https://example.com/thumb.jpg',
    })
    const state = markdownToLexicalState(markdown)

    const node = testFixture<SerializedVideoNode>(state.root.children[0])
    expect(node.type).toBe('video')
    expect(node.src).toBe('https://example.com/video.mp4')
    expect(node.caption).toContain('Demo video')
    expect(node.thumbnailSrc).toBe('https://example.com/thumb.jpg')

    const exported = lexicalStateToMarkdown(state)
    expect(exported.trim()).toBe(markdown)
  })

  it('round-trips a gallery card', function () {
    const markdown = inklingCard('gallery', {
      images: [{ src: 'https://example.com/a.jpg' }, { src: 'https://example.com/b.jpg' }],
      caption: 'Two photos',
    })
    const state = markdownToLexicalState(markdown)

    const node = testFixture<SerializedGalleryNode>(state.root.children[0])
    expect(node.type).toBe('gallery')
    expect(node.images).toHaveLength(2)
    expect(node.images[0].src).toBe('https://example.com/a.jpg')
    expect(node.images[1].src).toBe('https://example.com/b.jpg')
    expect(node.caption).toContain('Two photos')

    const exported = lexicalStateToMarkdown(state)
    expect(exported.trim()).toBe(markdown)
  })

  it('round-trips a bookmark card', function () {
    const markdown = inklingCard('bookmark', {
      url: 'https://example.com',
      title: 'Example',
      description: 'An example site',
    })
    const state = markdownToLexicalState(markdown)

    const node = testFixture<SerializedBookmarkNode>(state.root.children[0])
    expect(node.type).toBe('bookmark')
    expect(node.url).toBe('https://example.com')
    expect(node.metadata.title).toBe('Example')
    expect(node.metadata.description).toBe('An example site')

    const exported = lexicalStateToMarkdown(state)
    expect(exported.trim()).toBe(markdown)
  })

  it('round-trips a toggle card', function () {
    const markdown = inklingCard('toggle', {
      heading: 'Summary',
      content: 'Hidden details',
    })
    const state = markdownToLexicalState(markdown)

    const node = testFixture<SerializedToggleNode>(state.root.children[0])
    expect(node.type).toBe('toggle')
    expect(node.heading).toContain('Summary')
    expect(node.content).toContain('Hidden details')

    const exported = lexicalStateToMarkdown(state)
    expect(exported.trim()).toBe(markdown)
  })

  it('round-trips a callout card', function () {
    const markdown = inklingCard('callout', {
      text: 'Important note',
      backgroundColor: 'green',
    })
    const state = markdownToLexicalState(markdown)

    const node = testFixture<SerializedCalloutNode>(state.root.children[0])
    expect(node.type).toBe('callout')
    expect(node.calloutText).toContain('Important note')
    expect(node.backgroundColor).toBe('green')

    const exported = lexicalStateToMarkdown(state)
    expect(exported.trim()).toBe(markdown)
  })

  it('round-trips a markdown card', function () {
    const markdown = '```inkling:markdown\n# Inner heading\n\nSome **bold** text\n```'
    const state = markdownToLexicalState(markdown)

    const node = testFixture<SerializedMarkdownNode>(state.root.children[0])
    expect(node.type).toBe('markdown')
    expect(node.markdown).toBe('# Inner heading\n\nSome **bold** text')

    const exported = lexicalStateToMarkdown(state)
    expect(exported.trim()).toBe(markdown)
  })

  it('round-trips an empty markdown card', function () {
    const markdown = '```inkling:markdown\n\n```'
    const state = markdownToLexicalState(markdown)

    const node = testFixture<SerializedMarkdownNode>(state.root.children[0])
    expect(node.type).toBe('markdown')
    expect(node.markdown).toBe('')

    const exported = lexicalStateToMarkdown(state)
    expect(exported.trim()).toBe(markdown)
  })
})

describe('Markdown round-trip for host cards', function () {
  const musicPlayer: HostCard<'musicPlayer'> = defineCard({
    nodeType: 'musicPlayer',
    baseNode: generateDecoratorNode({
      nodeType: 'musicPlayer',
      properties: [{ name: 'src', default: '' }] as const,
    }),
    toolbarLabel: 'music-player',
    render: () => null,
    markdownFence: {
      schema: hostFenceSchema,
      getData: (node) => ({ src: testFixture<{ src: string }>(node).src }),
    },
  })

  defineCard({
    nodeType: 'fencelessWidget',
    baseNode: generateDecoratorNode({ nodeType: 'fencelessWidget' }),
    toolbarLabel: 'fenceless-widget',
    render: () => null,
  })

  it('speaks the registered host fence by default, without the cards option', function () {
    const markdown = inklingCard('musicPlayer', { src: 'https://example.com/song.mp3' })
    const state = markdownToLexicalState(markdown)

    const node = testFixture<{ type: string; src: string }>(state.root.children[0])
    expect(node.type).toBe('musicPlayer')
    expect(node.src).toBe('https://example.com/song.mp3')

    const exported = lexicalStateToMarkdown(state)
    expect(exported.trim()).toBe(markdown)
  })

  it('keeps the cards option working as an augment (idempotent for the registered handle)', function () {
    const markdown = inklingCard('musicPlayer', { src: 'https://example.com/song.mp3' })
    const state = markdownToLexicalState(markdown, { cards: [musicPlayer] })

    const node = testFixture<{ type: string; src: string }>(state.root.children[0])
    expect(node.type).toBe('musicPlayer')
    expect(node.src).toBe('https://example.com/song.mp3')

    const exported = lexicalStateToMarkdown(state, { cards: [musicPlayer] })
    expect(exported.trim()).toBe(markdown)
  })

  it('parses a state containing a fence-less registered host card, but speaks no fence for it', function () {
    const fencelessClass = getHostCardNodes().find((node) => node.getType() === 'fencelessWidget')
    expect(fencelessClass).toBeDefined()
    const source = createHeadlessEditor({ nodes: getHostCardNodes(), onError: () => undefined })
    let state: SerializedEditorState | undefined
    source.update(
      () => {
        $getRoot().append(new fencelessClass!())
      },
      { discrete: true },
    )
    state = source.getEditorState().toJSON()
    expect(() => lexicalStateToMarkdown(state)).not.toThrow()

    const imported = markdownToLexicalState(inklingCard('fencelessWidget', {}))
    const node = testFixture<{ type: string }>(imported.root.children[0])
    expect(node.type).not.toBe('fencelessWidget')
  })
})

describe('Malformed card fence payloads', function () {
  it('throws a descriptive TypeError naming the card when the fence body is null', function () {
    const markdown = '```inkling:html\nnull\n```'
    expect(() => markdownToLexicalState(markdown)).toThrow(TypeError)
    expect(() => markdownToLexicalState(markdown)).toThrow(
      "card markdown transformer: expected 'html' fence body to be a JSON object, got null",
    )
  })

  it('throws a descriptive TypeError naming the card when the fence body is a number', function () {
    const markdown = '```inkling:html\n42\n```'
    expect(() => markdownToLexicalState(markdown)).toThrow(TypeError)
    expect(() => markdownToLexicalState(markdown)).toThrow(
      "card markdown transformer: expected 'html' fence body to be a JSON object, got number",
    )
  })

  it('throws a descriptive TypeError naming the card and field when the fence body is an array', function () {
    const markdown = '```inkling:html\n[]\n```'
    expect(() => markdownToLexicalState(markdown)).toThrow(TypeError)
    expect(() => markdownToLexicalState(markdown)).toThrow(
      "card markdown transformer: expected 'html' fence body to be a JSON object, got an array",
    )
  })

  it('still imports a valid JSON object fence body', function () {
    const state = markdownToLexicalState(inklingCard('html', { html: '<b>hi</b>' }))
    const node = testFixture<SerializedHtmlNode>(state.root.children[0])
    expect(node.type).toBe('html')
    expect(node.html).toBe('<b>hi</b>')
  })
})
