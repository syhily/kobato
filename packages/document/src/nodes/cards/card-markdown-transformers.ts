import type { GalleryImage } from '@kobato/document/types/gallery'
import type { ElementTransformer, MultilineElementTransformer } from '@lexical/markdown'
import type { Klass, LexicalNode } from 'lexical'

import { $createAudioNode, type AudioNodeInstance } from '@kobato/document/nodes/AudioNode'
import { getNestedEditorSpecs } from '@kobato/document/nodes/base/card-specs'
import { $createBookmarkNode, type BookmarkNodeInstance } from '@kobato/document/nodes/BookmarkNode'
import { $createButtonNode, type ButtonNodeInstance } from '@kobato/document/nodes/ButtonNode'
import { $createCalloutNode, type CalloutNodeInstance } from '@kobato/document/nodes/CalloutNode'
import { CARD_WRAPPER_NODES } from '@kobato/document/nodes/cards/card-wrappers'
import { type CARD_DECLARATIONS } from '@kobato/document/nodes/cards/index'
import { $createFileNode, type FileNodeInstance } from '@kobato/document/nodes/FileNode'
import { $createGalleryNode, type GalleryNodeInstance } from '@kobato/document/nodes/GalleryNode'
import { $createHtmlNode, type HtmlNodeInstance } from '@kobato/document/nodes/HtmlNode'
import { $createImageNode, $isImageNode, ImageNode } from '@kobato/document/nodes/ImageNode'
import { $createToggleNode, type ToggleNodeInstance } from '@kobato/document/nodes/ToggleNode'
import { $createVideoNode, type VideoNodeInstance } from '@kobato/document/nodes/VideoNode'

export const IMAGE_CARD_TRANSFORMER: ElementTransformer = {
  dependencies: [ImageNode],
  export: (node) => {
    if (!$isImageNode(node)) {
      return null
    }
    return `![${node.alt || ''}](${node.src})`
  },
  regExp: /^!\[([^\]]*)\]\(([^)]+)\)$/,
  replace: (parentNode, _children, match, _isImport) => {
    const [, alt, src] = match
    const node = $createImageNode({ src, alt, caption: '' })
    parentNode.replace(node)
  },
  type: 'element',
}

export interface CardFencePayload {
  getData(node: LexicalNode): Record<string, unknown>
  createNode(data: Record<string, unknown>): LexicalNode
}
export function createCardTransformer({
  card,
  nodeClass,
  getData,
  createNode,
}: {
  card: string
  nodeClass: Klass<LexicalNode>
  getData: (node: LexicalNode) => Record<string, unknown>
  createNode: (data: Record<string, unknown>) => LexicalNode
}): MultilineElementTransformer {
  return {
    dependencies: [nodeClass],
    export: (node) => {
      if (!(node instanceof nodeClass)) {
        return null
      }
      const data = getData(node)
      return '```inkling:' + card + '\n' + JSON.stringify(data) + '\n```'
    },
    regExpEnd: /^```\s*$/,

    regExpStart: new RegExp('^```inkling:' + escapeRegExp(card) + '\\s*$'),
    replace: (rootNode, _children, _startMatch, _endMatch, linesInBetween, _isImport) => {
      const raw = linesInBetween?.join('\n') ?? ''
      const parsed: unknown = raw.trim() ? JSON.parse(raw) : {}
      if (typeof parsed !== 'object' || parsed === null) {
        throw new TypeError(
          `card markdown transformer: expected '${card}' fence body to be a JSON object, got ${describeValue(parsed)}`,
        )
      }

      const data: Record<string, unknown> = { ...parsed }
      const node = createNode(data)
      $detachNestedEditorsForRoundTrip(node)
      rootNode.append(node)
    },
    type: 'multiline-element',
  }
}

function $detachNestedEditorsForRoundTrip(node: LexicalNode): void {
  getNestedEditorSpecs(node).forEach((spec) => {
    Reflect.set(node, `__${spec.name}`, null)
  })
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function describeValue(value: unknown): string {
  return value === null ? 'null' : Array.isArray(value) ? 'an array' : typeof value
}

function str(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new TypeError(`card markdown transformer: expected '${field}' to be a string, got ${describeValue(value)}`)
  }
  return value
}

const GALLERY_IMAGE_STRING_FIELDS = ['src', 'fileName', 'alt', 'caption', 'href', 'previewSrc', 'title'] as const
const GALLERY_IMAGE_NUMBER_FIELDS = ['width', 'height', 'row'] as const

function galleryImageEntry(image: object, field: string, index: number): GalleryImage {
  const entry: Record<string, unknown> = { ...image }
  for (const key of GALLERY_IMAGE_STRING_FIELDS) {
    const value = entry[key]
    if (value !== undefined && typeof value !== 'string') {
      throw new TypeError(
        `card markdown transformer: expected '${field}[${index}].${key}' to be a string, got ${describeValue(value)}`,
      )
    }
  }
  for (const key of GALLERY_IMAGE_NUMBER_FIELDS) {
    const value = entry[key]
    if (value !== undefined && typeof value !== 'number') {
      throw new TypeError(
        `card markdown transformer: expected '${field}[${index}].${key}' to be a number, got ${describeValue(value)}`,
      )
    }
  }
  return {
    ...(entry.src !== undefined ? { src: optionalStringField(entry, 'src') } : {}),
    ...(entry.fileName !== undefined ? { fileName: optionalStringField(entry, 'fileName') } : {}),
    ...(entry.alt !== undefined ? { alt: optionalStringField(entry, 'alt') } : {}),
    ...(entry.caption !== undefined ? { caption: optionalStringField(entry, 'caption') } : {}),
    ...(entry.href !== undefined ? { href: optionalStringField(entry, 'href') } : {}),
    ...(entry.previewSrc !== undefined ? { previewSrc: optionalStringField(entry, 'previewSrc') } : {}),
    ...(entry.title !== undefined ? { title: optionalStringField(entry, 'title') } : {}),
    ...(entry.width !== undefined ? { width: requiredNumberField(entry, 'width') } : {}),
    ...(entry.height !== undefined ? { height: requiredNumberField(entry, 'height') } : {}),
    ...(entry.row !== undefined ? { row: requiredNumberField(entry, 'row') } : {}),
  }
}

function optionalStringField(entry: Record<string, unknown>, key: string): string | undefined {
  const value = entry[key]
  return typeof value === 'string' ? value : undefined
}

function requiredNumberField(entry: Record<string, unknown>, key: string): number | undefined {
  const value = entry[key]
  return typeof value === 'number' ? value : undefined
}

function galleryImages(value: unknown, field: string): GalleryImage[] {
  if (!Array.isArray(value)) {
    throw new TypeError(`card markdown transformer: expected '${field}' to be an array, got ${describeValue(value)}`)
  }

  return value.map((image: unknown, index) => {
    if (typeof image !== 'object' || image === null || Array.isArray(image)) {
      throw new TypeError(
        `card markdown transformer: expected '${field}[${index}]' to be an object, got ${describeValue(image)}`,
      )
    }
    return galleryImageEntry(image, field, index)
  })
}

type FenceCardNodeType = Extract<(typeof CARD_DECLARATIONS)[number], { markdown: { kind: 'fence' } }>['nodeType']
type CardWrapperDeclaration = (typeof CARD_WRAPPER_NODES)[number]
type FenceCardWrapper = Extract<CardWrapperDeclaration, { markdown: { kind: 'fence' } }>

function isFenceCard(card: CardWrapperDeclaration): card is FenceCardWrapper {
  return 'markdown' in card && card.markdown.kind === 'fence'
}

const CARD_FENCE_PAYLOADS: Record<FenceCardNodeType, CardFencePayload> = {
  audio: {
    getData: (node: AudioNodeInstance) => ({
      src: node.src,
      caption: node.title,
    }),
    createNode: (data) =>
      $createAudioNode({
        src: str(data.src, 'audio.src'),
        title: str(data.caption, 'audio.caption'),
      }),
  },
  bookmark: {
    getData: (node: BookmarkNodeInstance) => ({
      url: node.url,
      title: node.title,
      description: node.description,
    }),
    createNode: (data) =>
      $createBookmarkNode({
        url: str(data.url, 'bookmark.url'),
        metadata: {
          title: str(data.title, 'bookmark.title'),
          description: str(data.description, 'bookmark.description'),
        },
      }),
  },
  button: {
    getData: (node: ButtonNodeInstance) => ({
      buttonUrl: node.buttonUrl,
      buttonText: node.buttonText,
    }),
    createNode: (data) =>
      $createButtonNode({
        buttonUrl: str(data.buttonUrl, 'button.buttonUrl'),
        buttonText: str(data.buttonText, 'button.buttonText'),
      }),
  },
  callout: {
    getData: (node: CalloutNodeInstance) => ({
      text: node.calloutText,
      backgroundColor: node.backgroundColor,
    }),
    createNode: (data) =>
      $createCalloutNode({
        calloutText: str(data.text, 'callout.text'),
        backgroundColor: str(data.backgroundColor, 'callout.backgroundColor'),
      }),
  },
  file: {
    getData: (node: FileNodeInstance) => ({
      src: node.src,
      fileName: node.fileName,
      fileCaption: node.fileCaption,
    }),
    createNode: (data) =>
      $createFileNode({
        src: str(data.src, 'file.src'),
        fileName: str(data.fileName, 'file.fileName'),
        fileCaption: str(data.fileCaption, 'file.fileCaption'),
      }),
  },
  gallery: {
    getData: (node: GalleryNodeInstance) => ({
      images: node.images.flatMap((image) => (typeof image.src === 'string' ? [{ src: image.src }] : [])),
      caption: node.caption,
    }),
    createNode: (data) =>
      $createGalleryNode({
        images: galleryImages(data.images, 'gallery.images'),
        caption: str(data.caption, 'gallery.caption'),
      }),
  },
  html: {
    getData: (node: HtmlNodeInstance) => ({ html: node.html }),
    createNode: (data) => $createHtmlNode({ html: str(data.html, 'html.html') }),
  },
  toggle: {
    getData: (node: ToggleNodeInstance) => ({
      heading: node.heading,
      content: node.content,
    }),
    createNode: (data) =>
      $createToggleNode({
        heading: str(data.heading, 'toggle.heading'),
        content: str(data.content, 'toggle.content'),
      }),
  },
  video: {
    getData: (node: VideoNodeInstance) => ({
      src: node.src,
      caption: node.caption,
      thumbnailSrc: node.thumbnailSrc,
    }),
    createNode: (data) =>
      $createVideoNode({
        src: str(data.src, 'video.src'),
        caption: str(data.caption, 'video.caption'),
        thumbnailSrc: str(data.thumbnailSrc, 'video.thumbnailSrc'),
      }),
  },
}

export const CARD_MARKDOWN_DECLARATIONS = CARD_WRAPPER_NODES.map((card) => {
  const markdown = 'markdown' in card ? card.markdown : undefined

  const payload = isFenceCard(card) ? CARD_FENCE_PAYLOADS[card.nodeType] : undefined
  const markdownTransformer =
    markdown === undefined
      ? undefined
      : payload !== undefined
        ? createCardTransformer({ card: card.nodeType, nodeClass: card.node, ...payload })
        : card.nodeType === 'image'
          ? IMAGE_CARD_TRANSFORMER
          : undefined

  return Object.assign({}, card, { markdownTransformer })
})
