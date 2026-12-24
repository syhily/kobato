import type { CardUploadType } from '@kobato/document/nodes/cards/card-declaration'
import type { LexicalEditor } from 'lexical'

import { getRegisteredNodeMap } from '@kobato/document/utils/lexical-internals'

import type { CardMenuSource, MenuItem } from './card-menu-build'

import { cardFactsUploadType, resolveAllCardFacts } from './card-facts'
import { resolveCardMenuEntries } from './card-menus'

export interface EditorCardNode extends CardMenuSource {
  cardMenu: MenuItem[] | undefined
  uploadType?: CardUploadType
}
export function getEditorCardNodes(editor: LexicalEditor): [string, EditorCardNode][] {
  return getRegisteredCardNodes(new Set(getRegisteredNodeMap(editor).keys()))
}

export function getRegisteredCardNodes(registeredNodeTypes: ReadonlySet<string>): [string, EditorCardNode][] {
  return resolveAllCardFacts().flatMap((facts): [string, EditorCardNode][] => {
    if (!registeredNodeTypes.has(facts.nodeType)) {
      return []
    }

    return [
      [
        facts.nodeType,
        {
          cardMenu: resolveCardMenuEntries(facts),
          uploadType: cardFactsUploadType(facts),
        },
      ],
    ]
  })
}
