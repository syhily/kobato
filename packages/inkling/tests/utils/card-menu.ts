import type { MenuItem } from '../../src/nodes/cards/card-menu-build'

import { resolveCardFacts } from '../../src/nodes/cards/card-facts'
import { resolveCardMenuEntries } from '../../src/nodes/cards/card-menus'

export function getCardMenu(nodeType: string): MenuItem[] | undefined {
  const facts = resolveCardFacts(nodeType)
  return facts === undefined ? undefined : resolveCardMenuEntries(facts)
}
