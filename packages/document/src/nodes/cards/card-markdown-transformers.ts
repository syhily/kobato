import type { CardFenceMarkdownSpec } from '@kobato/document/nodes/cards/card-declaration'
import type { ElementTransformer, MultilineElementTransformer } from '@lexical/markdown'
import type { Klass, LexicalNode } from 'lexical'
import type z from 'zod'

import { getNestedEditorSpecs } from '@kobato/document/nodes/base/card-specs'
import { CARD_WRAPPER_NODES } from '@kobato/document/nodes/cards/card-wrappers'
import { $createImageNode, $isImageNode, ImageNode } from '@kobato/document/nodes/ImageNode'

const IMAGE_CARD_TRANSFORMER: ElementTransformer = {
  dependencies: [ImageNode],
  export: (node) => {
    if (!$isImageNode(node)) {
      return null
    }
    return `![${node.alt || ''}](${node.src})`
  },
  regExp: /^!\[([^\]]*)\]\(([^)]+)\)$/,
  replace: (parentNode, _children, match) => {
    const [, alt, src] = match
    const node = $createImageNode({ src, alt, caption: '' })
    parentNode.replace(node)
  },
  type: 'element',
}

export function createCardTransformer({
  card,
  nodeClass,
  schema,
  getData,
}: {
  card: string
  nodeClass: Klass<LexicalNode>
  schema: z.ZodType<Record<string, unknown>>
  getData: (node: LexicalNode) => Record<string, unknown>
}): MultilineElementTransformer {
  return {
    dependencies: [nodeClass],
    export: (node) => {
      if (!(node instanceof nodeClass)) {
        return null
      }
      return '```inkling:' + card + '\n' + JSON.stringify(getData(node)) + '\n```'
    },
    regExpEnd: /^```\s*$/,
    regExpStart: new RegExp('^```inkling:' + escapeRegExp(card) + '\\s*$'),
    replace: (rootNode, _children, _startMatch, _endMatch, linesInBetween) => {
      const raw = linesInBetween?.join('\n') ?? ''
      const parsed: unknown = raw.trim() ? JSON.parse(raw) : {}
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new TypeError(
          `card markdown transformer: expected '${card}' fence body to be a JSON object, got ${describeValue(parsed)}`,
        )
      }
      const validated = schema.safeParse(parsed)
      if (!validated.success) {
        const first = validated.error.issues[0]
        const field = formatFieldPath(card, first?.path ?? [])
        if (first?.code === 'invalid_type') {
          const expected = first.expected === 'string' ? 'a string' : `a ${first.expected}`
          throw new TypeError(
            `card markdown transformer: expected '${field}' to be ${expected}, got ${describeValue(first.input)}`,
          )
        }
        throw new TypeError(`card markdown transformer: invalid '${field}' value in fence body`)
      }
      const node = new nodeClass(validated.data)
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

function formatFieldPath(card: string, path: readonly PropertyKey[]): string {
  const suffix = path
    .map((segment, index) =>
      typeof segment === 'number' ? `[${segment}]` : index === 0 ? String(segment) : `.${String(segment)}`,
    )
    .join('')
  return suffix ? `${card}.${suffix}` : card
}

export const CARD_MARKDOWN_DECLARATIONS = CARD_WRAPPER_NODES.map((card) => {
  const markdown: CardFenceMarkdownSpec | { kind: 'exempt' } | undefined =
    'markdown' in card ? card.markdown : undefined
  const markdownTransformer: MultilineElementTransformer | ElementTransformer | undefined =
    markdown?.kind === 'fence'
      ? createCardTransformer({
          card: card.nodeType,
          nodeClass: card.node,
          schema: markdown.schema,
          getData: (node) => markdown.getData(node),
        })
      : card.nodeType === 'image'
        ? IMAGE_CARD_TRANSFORMER
        : undefined

  return Object.assign({}, card, { markdownTransformer })
})
