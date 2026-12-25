import type {
  CardSpecAccessorMap,
  CardSpecFieldMap,
  NestedEditorSpec,
  TransientPropSpec,
} from '@kobato/document/nodes/base/card-specs'
import type { CardImportSpec } from '@kobato/document/nodes/base/import-spec'
import type { CardDeclaration } from '@kobato/document/nodes/cards/card-declaration'
import type { LexicalNode } from 'lexical'
import type { ReactNode } from 'react'

import { narrowWith } from '@kobato/api/floor/utils/type-guards'
import { getTransientPropPrivateName } from '@kobato/document/nodes/base/card-specs'
import { ensureLexicalNodeOwnMethods } from '@kobato/document/nodes/base/ensure-node-own-methods'
import { defineFieldAccessor } from '@kobato/document/nodes/base/generate-decorator-node'
import { decorateCardNode } from '@kobato/document/nodes/card-decorate-slot'

function isCardClass(value: object): boolean {
  return (
    'prototype' in value &&
    'getType' in value &&
    typeof value.getType === 'function' &&
    'clone' in value &&
    typeof value.clone === 'function'
  )
}

export type CardNodeClass<TNode extends LexicalNode, D = unknown> = {
  [k in keyof typeof LexicalNode]: (typeof LexicalNode)[k]
} & {
  new (...args: unknown[]): TNode & { decorate(): ReactNode } & CardSpecFieldMap<D> &
    CardSpecAccessorMap<D> & {
      getDataset(): Record<string, unknown>
    }
  prototype: TNode & { decorate(): ReactNode } & CardSpecFieldMap<D> &
    CardSpecAccessorMap<D> & {
      getDataset(): Record<string, unknown>
    }
  readonly nestedEditors: readonly NestedEditorSpec[] | undefined
  readonly transientProps: readonly TransientPropSpec[] | undefined
  getPropertyDefaults(): Record<string, unknown>
  readonly importSpec?: CardImportSpec
  readonly urlTransformMap: Record<string, string | Record<string, string>>
}

export type CardAssemblyDeclaration = Pick<
  CardDeclaration,
  'nodeType' | 'baseNode' | 'nestedEditors' | 'transientProps'
>
export function assembleCardNode<
  TNode extends LexicalNode,
  D extends CardAssemblyDeclaration = CardAssemblyDeclaration,
>(declaration: D & { baseNode: new (...args: never[]) => TNode }): CardNodeClass<TNode, D> {
  const baseNode: new (...args: never[]) => LexicalNode = declaration.baseNode
  class AssembledCardNode extends baseNode {
    static nestedEditors = declaration.nestedEditors
    static transientProps = declaration.transientProps
    isInklingCard(): true {
      return true
    }
    decorate(): ReactNode {
      return decorateCardNode(this)
    }
  }

  for (const spec of declaration.transientProps ?? []) {
    if (!spec.accessor) {
      continue
    }
    defineFieldAccessor(AssembledCardNode.prototype, spec.name, getTransientPropPrivateName(spec))
  }

  ensureLexicalNodeOwnMethods(AssembledCardNode)

  const candidate: unknown = AssembledCardNode
  if (!narrowWith<CardNodeClass<TNode, D>>(candidate, isCardClass)) {
    throw new Error('assembled card node failed class shape validation')
  }
  return candidate
}

// oxlint-disable-next-line no-var
var assembledCardNodeCache: WeakMap<object, CardNodeClass<LexicalNode>> | undefined

export function assembleCardNodeOnce<
  TNode extends LexicalNode,
  D extends CardAssemblyDeclaration = CardAssemblyDeclaration,
>(declaration: D & { baseNode: new (...args: never[]) => TNode }): CardNodeClass<TNode, D> {
  assembledCardNodeCache ??= new WeakMap()
  const cached = assembledCardNodeCache.get(declaration)
  if (cached) {
    const cachedCandidate: unknown = cached
    if (!narrowWith<CardNodeClass<TNode, D>>(cachedCandidate, isCardClass)) {
      throw new Error('cached card node failed class shape validation')
    }
    return cachedCandidate
  }
  const assembled = assembleCardNode(declaration)
  assembledCardNodeCache.set(declaration, assembled)
  return assembled
}
