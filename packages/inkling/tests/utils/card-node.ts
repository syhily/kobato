import type { CardSpecFieldMap } from '@kobato/document/nodes/base/card-specs'
import type { GeneratedDecoratorNodeBase } from '@kobato/document/nodes/base/generate-decorator-node'
import type { codeBlockDeclaration } from '@kobato/document/nodes/cards/codeblock.declaration'
import type { LexicalNode } from 'lexical'

export type CardNode = LexicalNode &
  GeneratedDecoratorNodeBase & {
    isEmpty?(): boolean
    __openInEditMode?: CardSpecFieldMap<typeof codeBlockDeclaration>['__openInEditMode']
    clearOpenInEditMode?(): void
  }
