import type { ReactNode } from 'react'

import { CardPickerStoreContext } from '@kobato/inkling/context/CardPickerStoreContext'
import { createCardPickerStore, type CardPickerStore } from '@kobato/inkling/plugins/behaviour/card-picker-store'
export function createCardPickerStoreWrapper({ store = createCardPickerStore() }: { store?: CardPickerStore } = {}) {
  function CardPickerStoreWrapper({ children }: { children: ReactNode }) {
    return <CardPickerStoreContext.Provider value={store}>{children}</CardPickerStoreContext.Provider>
  }
  return { store, wrapper: CardPickerStoreWrapper }
}
