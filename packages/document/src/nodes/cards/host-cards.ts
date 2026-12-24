import type { CardNodeClass } from '@kobato/document/nodes/assemble-card-node'
import type { NestedEditorSpec, TransientPropSpec } from '@kobato/document/nodes/base/card-specs'
import type {
  CardBaseNodeClass,
  CardMenuDataset,
  CardMenuEntryCheck,
} from '@kobato/document/nodes/cards/card-declaration'
import type { HostCardMenuEntrySpec, HostCardSpec } from '@kobato/document/nodes/cards/host-card-registry'
import type { MultilineElementTransformer } from '@lexical/markdown'
import type { LexicalNode } from 'lexical'
import type { ReactNode } from 'react'

import { assembleCardNodeOnce } from '@kobato/document/nodes/assemble-card-node'
import { InklingDecoratorNode } from '@kobato/document/nodes/base/InklingDecoratorNode'
import { createCardTransformer } from '@kobato/document/nodes/cards/card-markdown-transformers'
import { hasHostCard, registerHostCard } from '@kobato/document/nodes/cards/host-card-registry'
import { CARD_DECLARATIONS } from '@kobato/document/nodes/cards/index'

export type { HostCardMenuEntrySpec, HostCardSpec } from '@kobato/document/nodes/cards/host-card-registry'

export interface HostCard<NodeType extends string = string, Spec = unknown> {
  nodeType: NodeType
  node: CardNodeClass<LexicalNode, Spec>
  markdownTransformer?: MultilineElementTransformer
}

type HostCardSpecWithParts<
  Spec,
  Transient extends readonly TransientPropSpec[],
  Nested extends readonly NestedEditorSpec[],
> = Spec & {
  transientProps?: Transient
  nestedEditors?: Nested
}
type HostMenuEntryShape<Dataset extends Record<string, unknown>> = Omit<
  HostCardMenuEntrySpec<Dataset>,
  'queryParams'
> & {
  queryParams?: readonly unknown[]
}

export function defineCard<
  NodeType extends string,
  B extends CardBaseNodeClass,
  Spec extends Omit<HostCardSpec<NodeType>, 'render' | 'menu' | 'transientProps' | 'nestedEditors'>,
  Transient extends readonly TransientPropSpec[] = readonly [],
  Nested extends readonly NestedEditorSpec[] = readonly [],
  const Menu extends readonly unknown[] = readonly [],
>(
  spec: Spec & {
    nodeType: NodeType
    baseNode: B
    transientProps?: Transient
    nestedEditors?: Nested
    menu?: readonly HostMenuEntryShape<CardMenuDataset<B, Transient, Nested>>[] &
      Menu &
      CardMenuEntryCheck<Menu, CardMenuDataset<B, Transient, Nested>>
    render(node: InstanceType<B>): ReactNode
  },
): HostCard<NodeType, HostCardSpecWithParts<Spec, Transient, Nested>> {
  if (!(spec.baseNode.prototype instanceof InklingDecoratorNode)) {
    throw new TypeError(
      `[defineCard] '${spec.nodeType}': baseNode must extend InklingDecoratorNode (build it with generateDecoratorNode)`,
    )
  }
  if (CARD_DECLARATIONS.some((declaration) => declaration.nodeType === spec.nodeType) || hasHostCard(spec.nodeType)) {
    throw new Error(`[defineCard] '${spec.nodeType}': a card with this nodeType is already declared`)
  }
  const node = assembleCardNodeOnce<LexicalNode, HostCardSpecWithParts<Spec, Transient, Nested>>(spec)
  registerHostCard({ nodeType: spec.nodeType, spec: requireHostSpec(spec) })
  const host: HostCard<NodeType, HostCardSpecWithParts<Spec, Transient, Nested>> = {
    nodeType: spec.nodeType,
    node,
  }
  if (spec.markdownFence) {
    host.markdownTransformer = createCardTransformer({ card: spec.nodeType, nodeClass: node, ...spec.markdownFence })
  }
  return host
}

function requireHostSpec(value: unknown): HostCardSpec {
  if (!isHostSpec(value)) {
    throw new Error('host card spec must declare render')
  }
  return value
}

function isHostSpec(value: unknown): value is HostCardSpec {
  return typeof value === 'object' && value !== null && 'render' in value && typeof value.render === 'function'
}
