import type { ExportDOMOptions, ExportDOMOutput } from '@kobato/document/nodes/base/export-dom'
import type { RenderContext } from '@kobato/document/nodes/base/render-context'
import type { DOMConversionMap, LexicalEditor, SerializedLexicalNode } from 'lexical'

import { narrowWith } from '@kobato/api/floor/utils/type-guards'
import { cleanBasicHtml } from '@kobato/document/html/clean-basic-html/index'
import {
  getNestedEditorSpecs,
  getTransientPropPrivateName,
  getTransientPropSpecs,
  type DecoratorNodeProperty,
  type NestedEditorSpec,
  type TransientPropSpec,
} from '@kobato/document/nodes/base/card-specs'
import {
  buildImportConversions,
  validateImportSpec,
  type CardImportSpec,
} from '@kobato/document/nodes/base/import-spec'
import { InklingDecoratorNode } from '@kobato/document/nodes/base/InklingDecoratorNode'
import { createRenderContext } from '@kobato/document/nodes/base/render-context'
import readTextContent from '@kobato/document/nodes/base/utils/read-text-content'
import { populateNestedEditor, setupNestedEditor } from '@kobato/document/nodes/nested-editors'
import { $generateHtmlFromNodes } from '@lexical/html'
import { isLexicalEditor } from 'lexical'

type RenderFn<TNode, TOutput extends ExportDOMOutput = ExportDOMOutput> = (
  node: TNode,
  context: RenderContext,
) => TOutput
type WidenLiteral<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends boolean
      ? boolean
      : T extends readonly (infer U)[]
        ? U[]
        : T
function validateArguments(nodeType: string, properties: readonly DecoratorNodeProperty[]) {
  /* c8 ignore start */
  if (!nodeType) {
    throw new Error('[generateDecoratorNode] A unique "nodeType" should be provided')
  }

  const declaredNames = new Set(properties.map((prop) => prop.name))

  properties.forEach((prop: DecoratorNodeProperty) => {
    if (!('name' in prop) || !('default' in prop)) {
      throw new Error('[generateDecoratorNode] Properties should have both "name" and "default" attributes.')
    }

    if (prop.urlType && !['url', 'html', 'markdown'].includes(prop.urlType)) {
      throw new Error('[generateDecoratorNode] "urlType" should be either "url", "html" or "markdown"')
    }

    if ('wordCount' in prop && typeof prop.wordCount !== 'boolean') {
      throw new Error('[generateDecoratorNode] "wordCount" should be of boolean type.')
    }

    prop.invalidates?.forEach((reference) => {
      if (!declaredNames.has(reference)) {
        throw new Error(
          `[generateDecoratorNode] ${nodeType}: property "${prop.name}" invalidates unknown property "${reference}" ` +
            `(declared properties: ${[...declaredNames].join(', ') || 'none'})`,
        )
      }
    })
  })
  /* c8 ignore stop */
}

export function applyArtifactSlotInvalidation<K extends string>(
  changed: boolean,
  writable: Record<K, unknown>,
  slotPrivateNames: readonly K[],
): void {
  if (!changed) {
    return
  }
  for (const name of slotPrivateNames) {
    writable[name] = ''
  }
}

export function redactDataUrlValue<T>(value: T): T | '<base64String>' {
  return typeof value === 'string' && value.startsWith('data:') ? '<base64String>' : value
}

export type DecoratorNodeValueMap<Props extends readonly DecoratorNodeProperty[]> = {
  [Prop in Props[number] as Prop['name']]: WidenLiteral<Prop['default']>
}

export type DecoratorNodeData<Props extends readonly DecoratorNodeProperty[]> = Partial<DecoratorNodeValueMap<Props>>

type GeneratedDecoratorNodeInstance<
  TDataset extends Record<string, unknown>,
  TOutput extends ExportDOMOutput = ExportDOMOutput,
  TSerialized extends SerializedLexicalNode = SerializedGeneratedDecoratorNode<TDataset>,
> = {
  exportDOM(editor: LexicalEditor, options?: ExportDOMOptions): TOutput
} & GeneratedDecoratorNodeBase<TDataset, TSerialized> &
  TDataset &
  PrivateDatasetFields<TDataset>

type PrivateDatasetFields<TDataset extends Record<string, unknown>> = {
  [K in keyof TDataset as `__${string & K}`]: TDataset[K]
}

export type SerializedGeneratedDecoratorNode<TDataset extends Record<string, unknown> = Record<string, unknown>> =
  SerializedLexicalNode & TDataset

export interface GeneratedDecoratorNodeClass<
  TDataset extends Record<string, unknown>,
  TOutput extends ExportDOMOutput = ExportDOMOutput,
  TSerialized extends SerializedLexicalNode = SerializedGeneratedDecoratorNode<TDataset>,
> {
  new (
    data?: Partial<TDataset> | Record<string, unknown>,
    key?: string,
  ): GeneratedDecoratorNodeInstance<TDataset, TOutput, TSerialized>
  prototype: GeneratedDecoratorNodeInstance<TDataset, TOutput, TSerialized>
  getType(): string
  clone<T extends GeneratedDecoratorNodeInstance<TDataset, TOutput, TSerialized>>(node: T): T
  transform(): null
  getPropertyDefaults(): TDataset
  readonly nestedEditors?: readonly NestedEditorSpec[]
  readonly transientProps?: readonly TransientPropSpec[]
  readonly urlTransformMap: Record<string, string | Record<string, string>>
  readonly importSpec: CardImportSpec | undefined
  importDOM(): DOMConversionMap | null
  importJSON(serializedNode: Record<string, unknown>): GeneratedDecoratorNodeInstance<TDataset, TOutput, TSerialized>
}

export interface GeneratedDecoratorNodeBase<
  TDataset extends Record<string, unknown> = Record<string, unknown>,
  TSerialized extends SerializedLexicalNode = SerializedGeneratedDecoratorNode<TDataset>,
> extends InklingDecoratorNode {
  getDataset(): Record<string, unknown>
  appendNestedEditorDataset<T extends Record<string, unknown>>(dataset: T): T
  appendTransientDataset<T extends Record<string, unknown>>(dataset: T): T
  serializeNestedEditorHtml<T extends Record<string, unknown>>(json: T): T
  exportJSON(): TSerialized
  isInklingCard(): true
  hasEditMode(): boolean
}

interface FieldCarrier {
  getLatest(): Record<string, unknown>
  getWritable(): Record<string, unknown>
}

export function defineFieldAccessor(
  prototype: object,
  name: string,
  privateName: string,
  onWrite?: (writable: Record<string, unknown>, newVal: unknown) => void,
): void {
  Object.defineProperty(prototype, name, {
    get: function (this: FieldCarrier) {
      return this.getLatest()[privateName]
    },
    set: function (this: FieldCarrier, newVal: unknown) {
      const writable = this.getWritable()
      onWrite?.(writable, newVal)
      writable[privateName] = newVal
    },
  })
}

function isPlainRecord(value: object): boolean {
  return !Array.isArray(value)
}

function isSerializedNode(value: object): boolean {
  return 'type' in value && typeof value.type === 'string' && 'version' in value
}

function resolveRenderInstance<
  TDataset extends Record<string, unknown>,
  TOutput extends ExportDOMOutput,
  TSerialized extends SerializedLexicalNode,
>(
  value: unknown,
  ..._witness: readonly GeneratedDecoratorNodeInstance<TDataset, TOutput, TSerialized>[]
): GeneratedDecoratorNodeInstance<TDataset, TOutput, TSerialized> {
  const candidate: unknown = value
  if (!narrowWith<GeneratedDecoratorNodeInstance<TDataset, TOutput, TSerialized>>(candidate, isRenderInstance)) {
    throw new Error('decorator node instance missing dataset accessor')
  }
  return candidate
}

function isRenderInstance(value: object): boolean {
  return (
    'getDataset' in value &&
    typeof value.getDataset === 'function' &&
    'exportDOM' in value &&
    typeof value.exportDOM === 'function'
  )
}

function isGeneratedNodeClass(value: object): boolean {
  return (
    'prototype' in value &&
    'getType' in value &&
    typeof value.getType === 'function' &&
    'getPropertyDefaults' in value &&
    typeof value.getPropertyDefaults === 'function' &&
    'clone' in value &&
    typeof value.clone === 'function'
  )
}

export function generateDecoratorNode<
  Props extends readonly DecoratorNodeProperty[] = readonly [],
  TSerialized extends SerializedLexicalNode = SerializedGeneratedDecoratorNode<DecoratorNodeValueMap<Props>>,
  TOutput extends ExportDOMOutput = ExportDOMOutput,
>({
  nodeType,
  properties,
  defaultRenderFn,
  version = 1,
  importSpec,
  hasEditMode = true,
}: {
  nodeType: string
  properties?: Props
  defaultRenderFn?: RenderFn<
    GeneratedDecoratorNodeInstance<DecoratorNodeValueMap<Props>, TOutput, TSerialized>,
    TOutput
  >
  version?: number
  importSpec?: CardImportSpec
  hasEditMode?: boolean
}): GeneratedDecoratorNodeClass<DecoratorNodeValueMap<Props>, TOutput, TSerialized> {
  const nodeProperties = properties ?? []

  validateArguments(nodeType, nodeProperties)

  const internalProps: (DecoratorNodeProperty & { privateName: string })[] = nodeProperties.map((prop) => ({
    ...prop,
    privateName: `__${prop.name}`,
  }))

  if (importSpec) {
    validateImportSpec(importSpec, internalProps, nodeType)
  }

  class GeneratedDecoratorNode extends InklingDecoratorNode {
    [key: string]: unknown

    static nestedEditors: readonly NestedEditorSpec[] | undefined = undefined

    static transientProps: readonly TransientPropSpec[] | undefined = undefined

    static importSpec: CardImportSpec | undefined = importSpec

    static importDOM() {
      return this.importSpec ? buildImportConversions(this.importSpec, this) : null
    }

    constructor(data: Partial<DecoratorNodeValueMap<Props>> | Record<string, unknown> = {}, key?: string) {
      super(key)
      const dataset: Record<string, unknown> = { ...data }
      internalProps.forEach((prop) => {
        this[prop.privateName] = dataset[prop.name] ?? prop.default
      })

      getNestedEditorSpecs(this).forEach((spec) => {
        const editorProperty = `__${spec.name}`
        const passedEditor = dataset[spec.name]
        const nestedEditor = setupNestedEditor({
          editor: isLexicalEditor(passedEditor) ? passedEditor : undefined,
          nodes: spec.nodes,
        })
        this[editorProperty] = nestedEditor

        const serialized = dataset[spec.serializedKey]
        if (!isLexicalEditor(passedEditor) && typeof serialized === 'string' && serialized) {
          this[`${editorProperty}InitialState`] = populateNestedEditor(nestedEditor, serialized)
        }
      })

      getTransientPropSpecs(this).forEach((spec) => {
        this[getTransientPropPrivateName(spec)] = spec.initial ? spec.initial(dataset) : dataset[spec.name]
      })
    }

    static getType() {
      return nodeType
    }

    isInklingCard(): true {
      return true
    }

    static clone(node: GeneratedDecoratorNodeInstance<DecoratorNodeValueMap<Props>, TOutput>) {
      return new this(node.getDataset(), node.__key)
    }

    static getPropertyDefaults() {
      const defaults = internalProps.reduce((obj: Record<string, unknown>, prop) => {
        obj[prop.name] = prop.default
        return obj
      }, {})
      const defaultsCandidate: unknown = defaults
      if (!narrowWith<DecoratorNodeValueMap<Props>>(defaultsCandidate, isPlainRecord)) {
        throw new Error('decorator node defaults must be a plain object')
      }
      return defaultsCandidate
    }

    static get urlTransformMap() {
      const map: Record<string, string> = {}

      internalProps.forEach((prop) => {
        if (prop.urlType) {
          if (prop.urlPath) {
            map[prop.urlPath] = prop.urlType
          } else {
            map[prop.name] = prop.urlType
          }
        }
      })

      return map
    }

    getDataset() {
      const self = this.getLatest()

      const dataset: Record<string, unknown> = {}
      internalProps.forEach((prop) => {
        dataset[prop.name] = self[prop.privateName]
      })

      return this.appendTransientDataset(this.appendNestedEditorDataset(dataset))
    }

    appendNestedEditorDataset<T extends Record<string, unknown>>(dataset: T): T {
      const specs = getNestedEditorSpecs(this)
      if (specs.length > 0) {
        const target = dataset
        const self = this.getLatest()
        specs.forEach((spec) => {
          Reflect.set(target, spec.name, self[`__${spec.name}`])
          if (spec.exposeInitialStateInDataset !== false) {
            Reflect.set(target, `${spec.name}InitialState`, self[`__${spec.name}InitialState`])
          }
        })
      }
      return dataset
    }

    appendTransientDataset<T extends Record<string, unknown>>(dataset: T): T {
      const specs = getTransientPropSpecs(this)
      if (specs.length > 0) {
        const target = dataset
        specs.forEach((spec) => {
          if (spec.datasetKey) {
            Reflect.set(target, spec.datasetKey, this[getTransientPropPrivateName(spec)])
          }
        })
      }
      return dataset
    }

    static importJSON(serializedNode: Record<string, unknown>) {
      const data: Record<string, unknown> = {}

      internalProps.forEach((prop) => {
        data[prop.name] = serializedNode[prop.name]
      })

      return new this(data)
    }

    exportJSON(): TSerialized {
      const dataset = {
        type: nodeType,
        version: version,
        ...internalProps.reduce((obj: Record<string, unknown>, prop) => {
          obj[prop.name] = prop.redactDataUrl ? redactDataUrlValue(this[prop.name]) : this[prop.name]
          return obj
        }, {}),
      }
      const serializedCandidate: unknown = this.serializeNestedEditorHtml(dataset)
      if (!narrowWith<TSerialized>(serializedCandidate, isSerializedNode)) {
        throw new Error('serialized decorator node missing type/version')
      }
      return serializedCandidate
    }

    serializeNestedEditorHtml<T extends Record<string, unknown>>(json: T): T {
      const target = json
      getNestedEditorSpecs(this).forEach((spec) => {
        const editor: unknown = this[`__${spec.name}`]
        if (isLexicalEditor(editor)) {
          editor.getEditorState().read(() => {
            const html = $generateHtmlFromNodes(editor, null)
            Reflect.set(target, spec.serializedKey, cleanBasicHtml(html, spec.cleanBasicHtml))
          })
        }
      })
      return json
    }

    exportDOM(_editor: LexicalEditor, options: ExportDOMOptions = {}): TOutput {
      if (!defaultRenderFn) {
        throw new Error(`[generateDecoratorNode] ${nodeType}: "defaultRenderFn" is required`)
      }

      const context = createRenderContext(options)
      return defaultRenderFn(resolveRenderInstance(this), context)
    }

    /* c8 ignore start */
    createDOM() {
      return document.createElement('div')
    }

    updateDOM() {
      return false
    }

    isInline() {
      return false
    }
    /* c8 ignore stop */

    hasEditMode() {
      return hasEditMode
    }

    getTextContent() {
      const self = this.getLatest()
      const propertiesWithText = nodeProperties.filter((prop) => !!prop.wordCount)

      const text = propertiesWithText
        .map((prop) => readTextContent(self, prop.name))
        .filter(Boolean)
        .join('\n')

      return text ? `${text}\n\n` : ''
    }
  }

  internalProps.forEach((prop) => {
    const invalidatedSlots = prop.invalidates?.map((name) => `__${name}`)

    defineFieldAccessor(
      GeneratedDecoratorNode.prototype,
      prop.name,
      prop.privateName,
      invalidatedSlots
        ? (writable, newVal) =>
            applyArtifactSlotInvalidation(writable[prop.privateName] !== newVal, writable, invalidatedSlots)
        : undefined,
    )
  })

  const classCandidate: unknown = GeneratedDecoratorNode
  if (
    !narrowWith<GeneratedDecoratorNodeClass<DecoratorNodeValueMap<Props>, TOutput, TSerialized>>(
      classCandidate,
      isGeneratedNodeClass,
    )
  ) {
    throw new Error('generated decorator node class failed shape validation')
  }
  return classCandidate
}
