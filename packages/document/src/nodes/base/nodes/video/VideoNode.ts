import type { CardImportSpec } from '@kobato/document/nodes/base/import-spec'
import type { EditorState, LexicalEditor } from 'lexical'

import { typedDefault } from '@kobato/api/floor/utils/type-guards'
import {
  type DecoratorNodeProperty,
  type NestedEditorSpec,
  type TransientPropSpec,
  transientInitialFileProp,
  transientTriggerFileDialogProp,
} from '@kobato/document/nodes/base/card-specs'
import {
  generateDecoratorNode,
  type DecoratorNodeData,
  type DecoratorNodeValueMap,
  type SerializedGeneratedDecoratorNode,
} from '@kobato/document/nodes/base/generate-decorator-node'
import { captionEditorSpecBase } from '@kobato/document/nodes/base/nodes/caption-editor-spec'
import { formatVideoDuration } from '@kobato/document/nodes/base/nodes/video/format-video-duration'
import { renderVideoNode } from '@kobato/document/nodes/base/nodes/video/video-renderer'

export const videoNestedEditors = [
  { ...captionEditorSpecBase, nullable: true },
] as const satisfies readonly NestedEditorSpec[]

export const videoTransientProps = [
  transientTriggerFileDialogProp,
  transientInitialFileProp,
] as const satisfies readonly TransientPropSpec[]

const videoProperties = [
  { name: 'src', default: '', urlType: 'url', redactDataUrl: true },
  { name: 'caption', default: '', urlType: 'html', wordCount: true },
  { name: 'fileName', default: '' },
  { name: 'mimeType', default: '' },
  { name: 'width', default: typedDefault<number | null>(null) },
  { name: 'height', default: typedDefault<number | null>(null) },
  { name: 'duration', default: 0 },
  { name: 'thumbnailSrc', default: '', urlType: 'url' },
  { name: 'customThumbnailSrc', default: '', urlType: 'url' },
  { name: 'thumbnailWidth', default: typedDefault<number | null>(null) },
  { name: 'thumbnailHeight', default: typedDefault<number | null>(null) },
  { name: 'cardWidth', default: 'regular' },
  { name: 'loop', default: false },
] as const satisfies readonly DecoratorNodeProperty[]

export const videoImportSpec = {
  conversions: [
    {
      tag: 'figure',
      priority: 1,
      guardClass: 'inkling-video-card',
      reads: [
        {
          name: 'src',
          kind: 'property',
          property: 'src',
          selector: '.inkling-video-container video',
          required: true,
        },
        { name: 'loop', kind: 'property', property: 'loop', selector: '.inkling-video-container video' },
        {
          name: 'cardWidth',
          kind: 'classMap',
          classMap: [
            { pattern: /(?:^|\s)inkling-width-(full)(?=\s|$)/ },
            { pattern: /(?:^|\s)inkling-width-(wide)(?=\s|$)/ },
          ],
          fallback: 'regular',
        },
        {
          name: 'duration',
          kind: 'html',
          selector: '.inkling-video-duration',
          trim: true,
          omit: 'falsy',
          parse: (raw) => {
            const [rawMinutes, rawSeconds = '0'] = raw.split(':')
            const minutes = Number.parseInt(rawMinutes.trim(), 10)
            const seconds = Number.parseInt(rawSeconds.trim(), 10)
            return Number.isFinite(minutes) && Number.isFinite(seconds) ? minutes * 60 + seconds : undefined
          },
        },
        { name: 'thumbnailSrc', kind: 'attribute', attribute: 'data-inkling-thumbnail', omit: 'falsy' },
        { name: 'customThumbnailSrc', kind: 'attribute', attribute: 'data-inkling-custom-thumbnail', omit: 'falsy' },
        { name: 'caption', kind: 'caption', omit: 'falsy' },
        {
          name: 'width',
          kind: 'property',
          property: 'width',
          selector: '.inkling-video-container video',
          omit: 'falsy',
        },
        {
          name: 'height',
          kind: 'property',
          property: 'height',
          selector: '.inkling-video-container video',
          omit: 'falsy',
        },
      ],
    },
  ],
} satisfies CardImportSpec

export type VideoData = DecoratorNodeData<typeof videoProperties>

export type SerializedVideoNode = SerializedGeneratedDecoratorNode<DecoratorNodeValueMap<typeof videoProperties>>

export class BaseVideoNode extends generateDecoratorNode({
  nodeType: 'video',
  properties: videoProperties,
  defaultRenderFn: renderVideoNode,
  importSpec: videoImportSpec,
}) {
  declare __triggerFileDialog: boolean
  declare triggerFileDialog: boolean
  declare __initialFile: File | undefined
  declare __captionEditor: LexicalEditor | null
  declare __captionEditorInitialState: EditorState | undefined

  get formattedDuration() {
    return formatVideoDuration(this.duration)
  }
}

export const $createBaseVideoNode = (dataset?: VideoData) => {
  return new BaseVideoNode(dataset)
}

export function $isVideoNode(node: unknown): node is BaseVideoNode {
  return node instanceof BaseVideoNode
}
