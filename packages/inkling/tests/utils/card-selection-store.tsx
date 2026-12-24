import type { ReactNode } from 'react'

import type { CardSelectionState, CardSelectionStore } from '../../src/plugins/behaviour/card-selection-store'

import { CardSelectionStoreContext } from '../../src/context/composer-handles'
import { createCardSelectionStore } from '../../src/plugins/behaviour/card-selection-store'
export function createCardSelectionStoreWrapper({
  store = createCardSelectionStore(),
  initialState = {},
}: {
  store?: CardSelectionStore
  initialState?: Partial<CardSelectionState>
} = {}) {
  store.setState(initialState)
  function CardSelectionStoreWrapper({ children }: { children: ReactNode }) {
    return <CardSelectionStoreContext.Provider value={store}>{children}</CardSelectionStoreContext.Provider>
  }
  return { store, wrapper: CardSelectionStoreWrapper }
}
