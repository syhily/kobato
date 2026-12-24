import type { CardSelectionState, CardSelectionStore } from '@kobato/inkling/plugins/behaviour/card-selection-store'
import type { ReactNode } from 'react'

import { CardSelectionStoreContext } from '@kobato/inkling/context/composer-handles'
import { createCardSelectionStore } from '@kobato/inkling/plugins/behaviour/card-selection-store'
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
